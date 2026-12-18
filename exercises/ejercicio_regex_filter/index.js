'use strict';

const http = require('http');

const PORT = Number(process.env.PORT) || 3007;
const MAX_BODY = 64 * 1024;

// Como en el start.sh del lab: la flag vive en PTLAB_KEY (default del repo).
if (!process.env.PTLAB_KEY) {
  process.env.PTLAB_KEY = 's3cr3t_fl4g_r3g3x_byp4ss';
}

// Bloqueo de keywords: substring case-sensitive, en orden de la lista
// (se reporta la primera que matchea: `child_process` → "process").
const blockedKeywords = [
  'process', 'require', 'child_process', 'exec', 'spawn',
  'mainModule', 'Function', 'eval', 'constructor', 'import',
];

// Detección de concatenación entre comillas del MISMO tipo. Regex idénticas
// a las del lab: comillas mixtas ("..." + '...'), entre paréntesis
// (("a") + ("b")) o .join() NO matchean → esos son los bypass.
const stringConcatPatterns = [
  /"\s*\+\s*"/,
  /'\s*\+\s*'/,
  /`\s*\+\s*`/,
];

function isBlocked(input) {
  for (const keyword of blockedKeywords) {
    if (input.includes(keyword)) return `keyword "${keyword}"`;
  }
  for (const pattern of stringConcatPatterns) {
    if (pattern.test(input)) return 'string concatenation';
  }
  return null;
}

function evaluate(expression) {
  if (!expression || typeof expression !== 'string') {
    return { error: 'Please provide a JavaScript expression.' };
  }
  const matched = isBlocked(expression);
  if (matched) {
    return { error: 'Blocked: ' + matched };
  }
  try {
    // Expresión superó los filtros — "safe to evaluate".
    return { result: String(eval(expression)) };
  } catch (err) {
    return { error: err.message };
  }
}

function parseExpression(contentType, body) {
  if (contentType.includes('application/json')) {
    return JSON.parse(body || '{}').expression;
  }
  return new URLSearchParams(body).get('expression');
}

const CSS = `
    body { font-family: system-ui, sans-serif; background: #0d1b2a; color: #e0e1dd; margin: 0; }
    .navbar { background: #0a0f1a; border-bottom: 1px solid #1f2d3d; padding: 0.75rem 1.5rem; }
    .navbar-brand { color: #8ecae6; font-weight: 600; text-decoration: none; }
    .hero { text-align: center; padding: 2rem 1rem 0.5rem; }
    .hero h1 { margin: 0; font-size: 2rem; color: #4cc9f0; }
    .hero p { color: #8ecae6; margin: 0.4rem 0 0; }
    .container { max-width: 860px; margin: 0 auto; padding: 1rem; }
    .card { background: #131c2b; border: 1px solid #2b3d52; border-radius: 8px; padding: 1rem 1.25rem; margin-bottom: 1rem; }
    .card h2 { margin-top: 0; font-size: 1.1rem; color: #4cc9f0; }
    code { background: #0d1b2a; padding: 0 0.3em; border-radius: 4px; color: #f4a261; }
    input[type=text] { width: 100%; box-sizing: border-box; padding: 0.6rem; border: 1px solid #2b3d52; border-radius: 6px; background: #0d1b2a; color: #e0e1dd; font-family: monospace; }
    button { padding: 0.6rem 1.2rem; border: 0; border-radius: 6px; background: #2a9d8f; color: #fff; cursor: pointer; margin-top: 0.6rem; font-weight: 600; }
    .result-box { font-family: monospace; white-space: pre-wrap; background: #0d1b2a; border-radius: 6px; padding: 0.75rem; margin-top: 0.75rem; }
    .error { color: #e63946; }
    .instructions { line-height: 1.6; }
`;

function renderPage(expression, resultHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JS Expression Evaluator</title>
  <style>${CSS}
/* ===== Hack The Box theme ===== */
body { background: #0d0d0d !important; color: #d8d8d8 !important; }
h1 { color: #9fef00 !important; }
h2 { color: #e6e6e6 !important; }
code { background: #0d0d0d !important; color: #9fef00 !important; }
label { color: #bfbfbf !important; }

.navbar { background: #101010 !important; border-bottom: 1px solid #262626 !important; }
.navbar-brand { color: #9fef00 !important; }
.hero h1 { color: #9fef00 !important; }
.hero p { color: #8b8b8b !important; }
.card { background: #161616 !important; border: 1px solid #262626 !important; }
.card h2 { color: #e6e6e6 !important; }
.instructions { color: #a9a9a9 !important; }
input[type=text], .form-control { background: #0d0d0d !important; border: 1px solid #262626 !important; color: #e6e6e6 !important; }
input[type=text]:focus, .form-control:focus { border-color: #9fef00 !important; }
button, .btn, .btn-primary { background: #9fef00 !important; color: #0d0d0d !important; border: 0 !important; }
button:hover, .btn:hover, .btn-primary:hover { background: #7acc00 !important; }

.result-box { background: #161616 !important; border: 1px solid #262626 !important; color: #d8d8d8 !important; }
.result-box.success { background: #101a00 !important; border: 1px solid #9fef00 !important; color: #9fef00 !important; }
.result-box.error { background: #1a0f0f !important; border: 1px solid #ff5f56 !important; color: #ff5f56 !important; }

</style>
</head>
<body>
  <nav class="navbar">
    <a class="navbar-brand" href="https://pentesterlab.com">PentesterLab</a>
  </nav>

  <div class="hero">
    <h1>JS Expression Evaluator</h1>
    <p>Keyword &amp; Concatenation Filter Sandbox</p>
  </div>

  <div class="container">
    <div class="card">
      <h2>Instructions</h2>
      <div class="instructions">
        Enter a JavaScript expression below to evaluate it on the server.<br>
        The server blocks dangerous keywords and detects string concatenation between quotes.<br>
        Your goal: bypass the filters and read the flag from the environment.
      </div>
    </div>

    <div class="card">
      <h2>Evaluate Expression</h2>
      <form id="evalForm">
        <div class="form-group">
          <input type="text" class="form-control" id="expression" name="expression"
                 placeholder='Try: 1 + 2, "hello".length, typeof []' autocomplete="off">
        </div>
        <button type="submit" class="btn btn-primary">Evaluate</button>
      </form>
      <div id="result">${resultHtml || ''}</div>
    </div>

    <div class="card">
      <h2>Security Filters</h2>
      <div class="instructions">
        The following keywords are blocked:<br>
        <code>process</code>, <code>require</code>, <code>child_process</code>,
        <code>exec</code>, <code>spawn</code>,
        <code>mainModule</code>, <code>Function</code>, <code>eval</code>,
        <code>constructor</code>, <code>import</code><br><br>
        String concatenation between quotes is also blocked:<br>
        <code>"..." + "..."</code>, <code>'...' + '...'</code>, <code>\`...\` + \`...\`</code>
      </div>
    </div>
  </div>

  <script>
    document.getElementById('evalForm').addEventListener('submit', function(e) {
      e.preventDefault();
      var expr = document.getElementById('expression').value.trim();
      if (!expr) return;

      var resultDiv = document.getElementById('result');
      resultDiv.innerHTML = '<div class="result-box">Evaluating...</div>';

      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/evaluate');
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.onload = function() {
        try {
          var data = JSON.parse(xhr.responseText);
          if (data.error) {
            resultDiv.innerHTML = '<div class="result-box error">Error: ' + escapeHtml(data.error) + '</div>';
          } else {
            resultDiv.innerHTML = '<div class="result-box">' + escapeHtml(data.result) + '</div>';
          }
        } catch (err) {
          resultDiv.innerHTML = '<div class="result-box error">Failed to parse response</div>';
        }
      };
      xhr.onerror = function() {
        resultDiv.innerHTML = '<div class="result-box error">Request failed</div>';
      };
      xhr.send(JSON.stringify({ expression: expr }));
    });

    function escapeHtml(text) {
      var div = document.createElement('div');
      div.appendChild(document.createTextNode(text));
      return div.innerHTML;
    }
  </script>
</body>
</html>
`;
}

const server = http.createServer((req, res) => {
  const sendJson = (obj) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj));
  };

  if (req.method === 'GET' && req.url.split('?')[0] === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderPage(null, ''));
    return;
  }

  if (req.method === 'POST' && req.url === '/evaluate') {
    let body = '';
    let overflow = false;
    req.on('data', (chunk) => {
      if (overflow) return;
      body += chunk;
      if (body.length > MAX_BODY) overflow = true;
    });
    req.on('end', () => {
      if (overflow) {
        sendJson({ error: 'Payload too large' });
        return;
      }
      let expression;
      try {
        expression = parseExpression(req.headers['content-type'] || '', body);
      } catch (err) {
        sendJson({ error: 'Please provide a JavaScript expression.' });
        return;
      }
      sendJson(evaluate(expression));
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`JS Expression Evaluator (regex filter) listening on http://localhost:${PORT}`);
});
