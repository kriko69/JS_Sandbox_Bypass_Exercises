// Sin 'use strict', igual que el app.js original del lab.
const http = require('http');
const vm = require('vm');

const PORT = Number(process.env.PORT) || 3011;
const MAX_BODY = 64 * 1024;

// Flag por defecto — la que greppea el test.sh oficial del lab.
if (!process.env.PTLAB_KEY) {
  process.env.PTLAB_KEY = 'NullProtoBypass_Fl4g_2024';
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
      background: #1a1a2e;
      color: #e0e0e0;
      min-height: 100vh;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      padding: 60px 20px;
    }
    .container {
      background: #16213e;
      border-radius: 12px;
      padding: 40px;
      max-width: 700px;
      width: 100%;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
    }
    h1 {
      color: #e94560;
      margin-bottom: 8px;
      font-size: 1.8rem;
    }
    .subtitle {
      color: #8a8a9a;
      margin-bottom: 24px;
      font-size: 0.95rem;
    }
    .info-box {
      background: #0f3460;
      border-left: 4px solid #e94560;
      padding: 14px 18px;
      border-radius: 4px;
      margin-bottom: 24px;
      font-size: 0.9rem;
      line-height: 1.6;
    }
    .info-box code {
      background: #1a1a2e;
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 0.85rem;
    }
    form { margin-bottom: 20px; }
    label {
      display: block;
      margin-bottom: 8px;
      font-weight: 600;
      color: #c0c0d0;
    }
    textarea {
      width: 100%;
      padding: 12px;
      border: 2px solid #0f3460;
      border-radius: 6px;
      background: #1a1a2e;
      color: #e0e0e0;
      font-family: 'Courier New', monospace;
      font-size: 0.95rem;
      resize: vertical;
      min-height: 80px;
      margin-bottom: 12px;
    }
    textarea:focus {
      outline: none;
      border-color: #e94560;
    }
    button {
      background: #e94560;
      color: white;
      border: none;
      padding: 10px 28px;
      border-radius: 6px;
      font-size: 1rem;
      cursor: pointer;
      transition: background 0.2s;
    }
    button:hover { background: #c73550; }
    .result-box {
      padding: 14px 18px;
      border-radius: 6px;
      margin-top: 16px;
      font-family: 'Courier New', monospace;
      word-break: break-all;
    }
    .result-box.success {
      background: #0a3d2a;
      border: 1px solid #1db954;
      color: #a0f0c0;
    }
    .result-box.error {
      background: #3d0a0a;
      border: 1px solid #b91d1d;
      color: #f0a0a0;
    }`;

// Réplica byte-a-byte de views/index.ejs (leído del lab vía RCE): los tags
// ejs no emiten nada, solo su texto circundante — por eso los tag-lines
// aportan su indentación + salto de línea y el body del if solo aparece
// cuando la condición se cumple.
function renderPage({ result = null, error = null, expression = '' } = {}) {
  let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JS Sandbox — Safe Evaluator</title>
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
    <p class="subtitle">Sandboxed with <code>vm.runInNewContext</code> &amp; null-prototype context</p>

    <div class="info-box">
      The sandbox context is created with <code>Object.create(null)</code> — no prototype chain on <code>this</code>.<br>
      Available utilities: <code>Math</code>, <code>parseInt</code>, <code>parseFloat</code>, <code>isNaN</code>, <code>JSON</code>.<br>
      Try expressions like <code>Math.sqrt(144)</code> or <code>parseInt("0xff", 16)</code>.
    </div>

    <form method="POST" action="/evaluate">
      <label for="expression">Expression:</label>
      <textarea id="expression" name="expression" placeholder="Enter a JavaScript expression...">${ejsEscape(expression)}</textarea>
      <button type="submit">Evaluate</button>
    </form>

    `;
  if (result !== null) {
    html += `
      <div class="result-box success">
        <strong>Result:</strong> ${ejsEscape(result)}
      </div>
    `;
  }
  html += `

    `;
  if (error) {
    html += `
      <div class="result-box error">
        <strong>Error:</strong> ${ejsEscape(error)}
      </div>
    `;
  }
  html += `
  </div>
</body>
</html>
`;
  return html;
}

// Sandbox idéntico al lab: null prototype + utilidades del host inyectadas +
// `constructor` sellado (el fix anti this.constructor) + timeout de 1s.
function runSandboxed(expression) {
  const sandbox = Object.create(null);

  sandbox.Math = Math;
  sandbox.parseInt = parseInt;
  sandbox.parseFloat = parseFloat;
  sandbox.isNaN = isNaN;
  sandbox.JSON = JSON;

  vm.createContext(sandbox);

  // Seal the constructor property to prevent the this.constructor escape
  Object.defineProperty(sandbox, 'constructor', {
    value: undefined,
    writable: false,
    configurable: false,
  });

  const result = vm.runInNewContext(expression, sandbox, { timeout: 1000 });
  return String(result);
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
        sendPage({ result: runSandboxed(expression), expression });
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
  console.log(`JS Sandbox (null prototype context) listening on http://localhost:${PORT}`);
});
