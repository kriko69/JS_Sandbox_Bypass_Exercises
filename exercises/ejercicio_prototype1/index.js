'use strict';

const http = require('http');

const PORT = Number(process.env.PORT) || 3003;
const MAX_BODY = 64 * 1024;

// Flag del lab; configurable por entorno para la réplica local.
const FLAG = process.env.FLAG || '8d75b5cb-f3c3-4e40-9849-36a58b6fd9f3';
const SUCCESS_MESSAGE =
  'Congratulations! You navigated the prototype chain to reach the Function constructor.';

// El lab evalúa la expression con JavaScript directamente (sin sandbox):
// por eso `Function`, `"".sub.constructor`, `[].filter.constructor`, ...
// llegan al constructor Function y revelan la flag.
function evaluate(expression) {
  const value = eval(expression);
  if (value === Function) {
    return { success: true, flag: FLAG, message: SUCCESS_MESSAGE };
  }
  return { result: String(value) };
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JS Expression Evaluator</title>
  <style>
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
    .success { color: #2a9d8f; }
    .instructions { line-height: 1.6; }
  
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
    <p>Prototype Chain Navigation</p>
  </div>

  <div class="container">
    <div class="card">
      <h2>Instructions</h2>
      <div class="instructions">
        Enter a JavaScript expression below to evaluate it on the server.<br>
        Your goal: find an expression that evaluates to the <code>Function</code> constructor.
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
      <div id="result"></div>
    </div>

    <div class="card">
      <h2>How It Works</h2>
      <div class="instructions">
        The server evaluates your expression using JavaScript and returns the result.<br>
        The result is coerced to a string using <code>String()</code> before display.<br>
        If your expression evaluates to the <code>Function</code> constructor, the flag is revealed.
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
          } else if (data.success) {
            resultDiv.innerHTML = '<div class="result-box success">Flag: ' + escapeHtml(data.flag) + '\\n\\n' + escapeHtml(data.message) + '</div>';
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

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url.split('?')[0] === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGE);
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
        sendJson(res, 413, { error: 'Payload too large' });
        return;
      }
      let expression;
      try {
        const parsed = JSON.parse(body || '{}');
        if (typeof parsed.expression !== 'string') throw new Error('Missing "expression" string');
        expression = parsed.expression;
      } catch (err) {
        sendJson(res, 400, { error: err.message });
        return;
      }
      try {
        sendJson(res, 200, evaluate(expression));
      } catch (err) {
        sendJson(res, 200, { error: err.message });
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`JS Expression Evaluator (prototype chain) listening on http://localhost:${PORT}`);
});
