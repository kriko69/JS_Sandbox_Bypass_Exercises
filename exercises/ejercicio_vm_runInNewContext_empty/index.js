// Sin 'use strict', igual que el app.js original del lab.
const http = require('http');
const vm = require('vm');

const PORT = Number(process.env.PORT) || 3010;
const MAX_BODY = 64 * 1024;

// Flag por defecto, igual que el Dockerfile y test.sh del lab.
if (!process.env.PTLAB_KEY) {
  process.env.PTLAB_KEY = 'PentesterLabJsSandbox2026';
}

// Escape de ejs (`<%=`): & < > " '
function ejsEscape(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&#34;')
    .replace(/'/g, '&#39;');
}

const CSS = `    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      background: #0f1117;
      color: #e1e4e8;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .container {
      background: #1c1f26;
      border: 1px solid #2d333b;
      border-radius: 12px;
      padding: 40px;
      max-width: 600px;
      width: 90%;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
    }
    h1 {
      font-size: 1.5rem;
      margin-bottom: 8px;
      color: #58a6ff;
    }
    .subtitle {
      color: #8b949e;
      font-size: 0.9rem;
      margin-bottom: 24px;
    }
    .info-box {
      background: #161b22;
      border: 1px solid #30363d;
      border-radius: 8px;
      padding: 14px;
      margin-bottom: 24px;
      font-size: 0.85rem;
      color: #8b949e;
    }
    .info-box code {
      background: #0d1117;
      padding: 2px 6px;
      border-radius: 4px;
      color: #79c0ff;
      font-size: 0.85rem;
    }
    form { display: flex; flex-direction: column; gap: 12px; }
    label {
      font-size: 0.85rem;
      color: #c9d1d9;
      font-weight: 600;
    }
    textarea {
      background: #0d1117;
      border: 1px solid #30363d;
      border-radius: 8px;
      padding: 12px;
      color: #e1e4e8;
      font-family: 'Fira Code', 'Consolas', monospace;
      font-size: 0.9rem;
      resize: vertical;
      min-height: 80px;
      transition: border-color 0.2s;
    }
    textarea:focus {
      outline: none;
      border-color: #58a6ff;
    }
    button {
      background: #238636;
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 10px 20px;
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.2s;
    }
    button:hover { background: #2ea043; }
    .result-box {
      margin-top: 20px;
      padding: 14px;
      border-radius: 8px;
      font-family: 'Fira Code', 'Consolas', monospace;
      font-size: 0.9rem;
      word-break: break-all;
    }
    .result-box.success {
      background: #0d2818;
      border: 1px solid #238636;
      color: #3fb950;
    }
    .result-box.error {
      background: #2d1117;
      border: 1px solid #f85149;
      color: #f85149;
    }`;

// Réplica de views/index.ejs. Regla de whitespace de los tag-lines de ejs
// (misma que el lab, verificada con cat -A): bloque presente =
// `    \n` + div + `    \n`; bloque ausente = solo `    \n`.
function renderPage({ result = null, error = null, expression = '' } = {}) {
  const resultBlock =
    result !== null
      ? `    \n      <div class="result-box success"><strong>Result:</strong> ${ejsEscape(result)}</div>\n    \n`
      : '    \n';
  const errorBlock =
    error !== null
      ? `    \n      <div class="result-box error"><strong>Error:</strong> ${ejsEscape(error)}</div>\n    \n`
      : '    \n';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JS Expression Evaluator</title>
  <style>
${CSS}
  
/* ===== Hack The Box theme ===== */
body { background: #0d0d0d !important; color: #d8d8d8 !important; }
h1 { color: #9fef00 !important; }
h2 { color: #e6e6e6 !important; }
code { background: #0d0d0d !important; color: #9fef00 !important; }
label { color: #bfbfbf !important; }

.container { background: #161616 !important; border: 1px solid #262626 !important; box-shadow: none !important; }
.subtitle { color: #8b8b8b !important; }
.info-box { background: #1a1a1a !important; border: 1px solid #262626 !important; border-left: 3px solid #9fef00 !important; color: #a9a9a9 !important; }
.info-box p, .info-box li, .info-box ul { color: #a9a9a9 !important; }
textarea { background: #0d0d0d !important; border: 1px solid #262626 !important; color: #e6e6e6 !important; }
textarea:focus { border-color: #9fef00 !important; }
input[type=text], .form-control { background: #0d0d0d !important; border: 1px solid #262626 !important; color: #e6e6e6 !important; }
input[type=text]:focus, .form-control:focus { border-color: #9fef00 !important; }
button, .btn, .btn-primary { background: #9fef00 !important; color: #0d0d0d !important; border: 0 !important; }
button:hover, .btn:hover, .btn-primary:hover { background: #7acc00 !important; }

.result-box { background: #161616 !important; border: 1px solid #262626 !important; color: #d8d8d8 !important; }
.result-box.success { background: #101a00 !important; border: 1px solid #9fef00 !important; color: #9fef00 !important; }
.result-box.error { background: #1a0f0f !important; border: 1px solid #ff5f56 !important; color: #ff5f56 !important; }

.vars { color: #8b8b8b !important; }

</style>
</head>
<body>
  <div class="container">
    <h1>JS Expression Evaluator</h1>
    <p class="subtitle">Evaluate JavaScript expressions in a sandboxed environment</p>
    <div class="info-box">
      Expressions are evaluated using <code>vm.runInNewContext()</code> with an empty context.
      No globals such as <code>process</code>, <code>require</code>, or <code>console</code> are available.
    </div>
    <form method="POST" action="/evaluate">
      <label for="expression">Expression</label>
      <textarea id="expression" name="expression" placeholder="e.g. 2 + 2, Math.sqrt(16), [1,2,3].map(x => x*2)">${ejsEscape(expression)}</textarea>
      <button type="submit">Evaluate</button>
    </form>
${resultBlock}${errorBlock}  </div>
</body>
</html>
`;
}

function parseExpression(contentType, body) {
  if (contentType.includes('application/json')) {
    return JSON.parse(body || '{}').expression;
  }
  return new URLSearchParams(body).get('expression');
}

const server = http.createServer((req, res) => {
  const sendPage = (props) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderPage(props));
  };

  if (req.method === 'GET' && req.url.split('?')[0] === '/') {
    sendPage();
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
        sendPage({ error: 'Please enter an expression.' });
        return;
      }
      let expression;
      try {
        expression = parseExpression(req.headers['content-type'] || '', body) || '';
      } catch (err) {
        expression = '';
      }

      if (!expression.trim()) {
        sendPage({ error: 'Please enter an expression.', expression });
        return;
      }

      try {
        // Sandbox idéntico al lab: contexto vacío + timeout de 1s.
        const sandbox = {};
        const result = vm.runInNewContext(expression, sandbox, { timeout: 1000 });
        sendPage({ result: String(result), expression });
      } catch (err) {
        sendPage({ error: err.message, expression });
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`JS Expression Evaluator (vm.runInNewContext sandbox) listening on http://localhost:${PORT}`);
});
