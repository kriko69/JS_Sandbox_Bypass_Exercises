// Sin 'use strict', igual que el app.js original: eval en modo sloppy.
const http = require('http');

const PORT = Number(process.env.PORT) || 3009;
const MAX_BODY = 64 * 1024;

// Flag por defecto, igual que el Dockerfile y test.sh del lab.
if (!process.env.PTLAB_KEY) {
  process.env.PTLAB_KEY = 'PentesterLabJsSandbox2026';
}

/**
 * Sanitizes user input by removing dangerous patterns.
 * Copia exacta del lab: 10 reemplazos con sus flags (Function es /g sin i,
 * exec[A-Z] exige mayúscula tras exec — por eso `exec` solo no se toca).
 */
function sanitize(input) {
  let clean = input;
  clean = clean.replace(/process/gi, '');
  clean = clean.replace(/require/gi, '');
  clean = clean.replace(/constructor/gi, '');
  clean = clean.replace(/eval/gi, '');
  clean = clean.replace(/Function/g, '');
  clean = clean.replace(/__proto__/gi, '');
  clean = clean.replace(/prototype/gi, '');
  clean = clean.replace(/child_process/gi, '');
  clean = clean.replace(/exec[A-Z]/gi, '');
  clean = clean.replace(/spawn/gi, '');
  return clean;
}

// eval al top-level del módulo (arrow): `this` = module.exports, require y
// process en scope — como en el lab.
const evaluate = (expr) => {
  if (expr === undefined || expr === null) {
    return { error: 'Missing expression parameter' };
  }

  let sanitized;
  try {
    // Sanitize solo funciona con strings: arrays/números/booleanos no tienen
    // .replace → TypeError → el catch de abajo. ESE ES EL BUG.
    sanitized = sanitize(expr);
  } catch (e) {
    // Type confusion: se evalúa String(expr) SIN sanitizar.
    sanitized = String(expr);
  }

  try {
    const result = eval(sanitized);
    return { result };
  } catch (e) {
    return { error: 'Evaluation error: ' + e.message };
  }
};

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JS Expression Evaluator</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      background: #1a1a2e;
      color: #e0e0e0;
      min-height: 100vh;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .container {
      background: #16213e;
      border-radius: 12px;
      padding: 40px;
      width: 100%;
      max-width: 600px;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
    }
    h1 {
      text-align: center;
      margin-bottom: 8px;
      color: #e94560;
      font-size: 1.8rem;
    }
    .subtitle {
      text-align: center;
      color: #888;
      margin-bottom: 30px;
      font-size: 0.9rem;
    }
    .form-group { margin-bottom: 20px; }
    label {
      display: block;
      margin-bottom: 8px;
      font-weight: 600;
      color: #c0c0c0;
    }
    textarea {
      width: 100%;
      padding: 12px;
      border: 2px solid #333;
      border-radius: 8px;
      background: #0f3460;
      color: #e0e0e0;
      font-family: 'Courier New', monospace;
      font-size: 14px;
      resize: vertical;
      min-height: 80px;
    }
    textarea:focus {
      outline: none;
      border-color: #e94560;
    }
    button {
      width: 100%;
      padding: 12px;
      background: #e94560;
      color: white;
      border: none;
      border-radius: 8px;
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.2s;
    }
    button:hover { background: #c73e54; }
    .result {
      margin-top: 20px;
      padding: 16px;
      background: #0f3460;
      border-radius: 8px;
      border: 1px solid #333;
      font-family: 'Courier New', monospace;
      font-size: 14px;
      white-space: pre-wrap;
      word-break: break-all;
      display: none;
    }
    .result.error { border-color: #e94560; color: #ff6b6b; }
    .result.success { border-color: #4ecca3; color: #4ecca3; }
    .info {
      margin-top: 24px;
      padding: 16px;
      background: #0a1628;
      border-radius: 8px;
      font-size: 0.85rem;
      color: #777;
      line-height: 1.6;
    }
    .info code {
      background: #16213e;
      padding: 2px 6px;
      border-radius: 4px;
      color: #4ecca3;
    }
  
/* ===== Hack The Box theme ===== */
body { background: #0d0d0d !important; color: #d8d8d8 !important; }
h1 { color: #9fef00 !important; }
h2 { color: #e6e6e6 !important; }
code { background: #0d0d0d !important; color: #9fef00 !important; }
label { color: #bfbfbf !important; }

.container { background: #161616 !important; border: 1px solid #262626 !important; box-shadow: none !important; }
.subtitle { color: #8b8b8b !important; }
textarea { background: #0d0d0d !important; border: 1px solid #262626 !important; color: #e6e6e6 !important; }
textarea:focus { border-color: #9fef00 !important; }
input[type=text], .form-control { background: #0d0d0d !important; border: 1px solid #262626 !important; color: #e6e6e6 !important; }
input[type=text]:focus, .form-control:focus { border-color: #9fef00 !important; }
button, .btn, .btn-primary { background: #9fef00 !important; color: #0d0d0d !important; border: 0 !important; }
button:hover, .btn:hover, .btn-primary:hover { background: #7acc00 !important; }

.result, .output { background: #161616 !important; border: 1px solid #262626 !important; color: #d8d8d8 !important; }
.result.success, .output.result { background: #101a00 !important; border: 1px solid #9fef00 !important; color: #9fef00 !important; }
.result.error, .output.error { background: #1a0f0f !important; border: 1px solid #ff5f56 !important; color: #ff5f56 !important; }
.info { background: #1a1a1a !important; border: 1px solid #262626 !important; }
.info h3 { color: #9fef00 !important; }
.info p { color: #a9a9a9 !important; }

</style>
</head>
<body>
  <div class="container">
    <h1>JS Expression Evaluator</h1>
    <p class="subtitle">Safely evaluate JavaScript expressions</p>

    <div class="form-group">
      <label for="expression">Expression:</label>
      <textarea id="expression" placeholder="e.g. 2 + 2, Math.sqrt(16), 'hello'.toUpperCase()"></textarea>
    </div>

    <button onclick="runEvaluate()">Evaluate</button>

    <div id="result" class="result"></div>

    <div class="info">
      <strong>Security:</strong> Input is sanitized to remove dangerous keywords
      (<code>process</code>, <code>require</code>, <code>constructor</code>,
      <code>eval</code>, <code>Function</code>, etc.) before evaluation.
    </div>
  </div>

  <script>
    async function runEvaluate() {
      const expr = document.getElementById('expression').value;
      const resultDiv = document.getElementById('result');

      if (!expr.trim()) return;

      resultDiv.style.display = 'block';
      resultDiv.className = 'result';
      resultDiv.textContent = 'Evaluating...';

      try {
        const resp = await fetch('/eval', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expression: expr })
        });
        const data = await resp.json();

        if (data.error) {
          resultDiv.className = 'result error';
          resultDiv.textContent = 'Error: ' + data.error;
        } else {
          resultDiv.className = 'result success';
          resultDiv.textContent = 'Result: ' + JSON.stringify(data.result);
        }
      } catch (e) {
        resultDiv.className = 'result error';
        resultDiv.textContent = 'Request failed: ' + e.message;
      }
    }

    document.getElementById('expression').addEventListener('keydown', function(e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        evaluate();
      }
    });
  </script>
</body>
</html>
`;

function sendJson(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url.split('?')[0] === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGE);
    return;
  }

  if (req.method === 'POST' && req.url === '/eval') {
    let body = '';
    let overflow = false;
    req.on('data', (chunk) => {
      if (overflow) return;
      body += chunk;
      if (body.length > MAX_BODY) overflow = true;
    });
    req.on('end', () => {
      if (overflow) {
        sendJson(res, { error: 'Missing expression parameter' });
        return;
      }
      let parsed;
      try {
        const contentType = req.headers['content-type'] || '';
        parsed = contentType.includes('application/json')
          ? JSON.parse(body || '{}')
          : Object.fromEntries(new URLSearchParams(body));
      } catch (err) {
        sendJson(res, { error: 'Missing expression parameter' });
        return;
      }
      sendJson(res, evaluate(parsed.expression));
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`JS Expression Evaluator (type confusion) listening on http://localhost:${PORT}`);
});
