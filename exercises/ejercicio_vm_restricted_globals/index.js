const http = require('http');
const vm = require('vm');

const PORT = Number(process.env.PORT) || 3012;
const MAX_BODY = 64 * 1024;

// Flag por defecto — la que greppea el test.sh oficial del lab.
if (!process.env.PTLAB_KEY) {
  process.env.PTLAB_KEY = 'PentesterLabJsSandbox2026';
}

// ---------------------------------------------------------------------------
// Réplica exacta de createSandbox() del app.js del lab:
//   - base null prototype
//   - safeMath: métodos del host COPIADOS SIN envolver (el hueco: sqrt.constructor
//     sigue siendo el Function del host)
//   - wrapFunction(): envuelve el resto con .constructor sellado en undefined
//   - todo congelado
// ---------------------------------------------------------------------------
function createSandbox() {
  const sandbox = Object.create(null);

  // Provide Math utilities without exposing a real Math object prototype
  const safeMath = Object.create(null);
  safeMath.abs = Math.abs;
  safeMath.ceil = Math.ceil;
  safeMath.floor = Math.floor;
  safeMath.max = Math.max;
  safeMath.min = Math.min;
  safeMath.pow = Math.pow;
  safeMath.round = Math.round;
  safeMath.sqrt = Math.sqrt;
  safeMath.PI = Math.PI;
  safeMath.E = Math.E;
  Object.freeze(safeMath);
  sandbox.Math = safeMath;

  // Wrap safe global functions so their .constructor property is inaccessible
  function wrapFunction(fn) {
    const wrapped = function (...args) { return fn(...args); };
    Object.defineProperty(wrapped, 'constructor', {
      value: undefined,
      writable: false,
      enumerable: false,
      configurable: false,
    });
    return wrapped;
  }

  sandbox.parseInt = wrapFunction(parseInt);
  sandbox.parseFloat = wrapFunction(parseFloat);
  sandbox.isNaN = wrapFunction(isNaN);
  sandbox.isFinite = wrapFunction(isFinite);
  sandbox.Number = wrapFunction(Number);
  sandbox.String = wrapFunction(String);
  sandbox.Boolean = wrapFunction(Boolean);

  // Provide a safe console that only supports log
  const safeConsole = Object.create(null);
  safeConsole.log = wrapFunction(console.log);
  Object.freeze(safeConsole);
  sandbox.console = safeConsole;

  // Freeze the entire sandbox to prevent property tampering
  Object.freeze(sandbox);

  return sandbox;
}

// Input validation — block known dangerous patterns before evaluation
function isBlocked(code) {
  const blocked = [
    /this\s*\.\s*constructor/,           // this.constructor chain
    /this\s*\[\s*['"]constructor['"]\]/,  // this["constructor"]
    /__proto__/,                          // __proto__ traversal
    /getPrototypeOf/,                     // Object.getPrototypeOf
    /\bprocess\b/,                        // direct process access
    /\brequire\b/,                        // require() calls
    /\bmainModule\b/,                     // process.mainModule
  ];

  for (const pattern of blocked) {
    if (pattern.test(code)) {
      return true;
    }
  }
  return false;
}

function parseCode(contentType, body) {
  if (contentType.includes('application/json')) {
    return JSON.parse(body || '{}').code;
  }
  return new URLSearchParams(body).get('code');
}

const server = http.createServer((req, res) => {
  const sendJson = (obj) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj));
  };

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
        sendJson({ error: 'Please provide a JavaScript expression.' });
        return;
      }
      let code;
      try {
        code = parseCode(req.headers['content-type'] || '', body);
      } catch (err) {
        code = undefined;
      }

      if (!code || typeof code !== 'string') {
        sendJson({ error: 'Please provide a JavaScript expression.' });
        return;
      }

      if (code.length > 2000) {
        sendJson({ error: 'Expression too long (max 2000 characters).' });
        return;
      }

      // Block known escape patterns at the input level
      if (isBlocked(code)) {
        sendJson({ error: 'Blocked: expression contains restricted patterns.' });
        return;
      }

      try {
        const sandbox = createSandbox();

        const result = vm.runInNewContext(code, sandbox, {
          timeout: 3000,
          displayErrors: false,
        });

        // Block results whose constructor is the host Object
        if (result !== null && result !== undefined && typeof result === 'object') {
          if (result.constructor === Object) {
            sendJson({ error: 'Object literal results are not allowed.' });
            return;
          }
        }

        sendJson({ result: String(result) });
      } catch (err) {
        sendJson({ error: 'Execution error: ' + err.message });
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

// Página exacta de public/index.html del lab (CSS + cliente XHR verbatim).
const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Hardened JS Evaluator</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: #0a0e17;
      color: #c9d1d9;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    header {
      width: 100%;
      background: linear-gradient(135deg, #161b22 0%, #1a1f2e 100%);
      border-bottom: 1px solid #30363d;
      padding: 1.5rem 2rem;
      text-align: center;
    }
    header h1 {
      font-size: 1.6rem;
      color: #58a6ff;
      font-weight: 600;
    }
    header p {
      color: #8b949e;
      margin-top: 0.4rem;
      font-size: 0.9rem;
    }
    .container {
      max-width: 720px;
      width: 100%;
      padding: 2rem 1.5rem;
    }
    .card {
      background: #161b22;
      border: 1px solid #30363d;
      border-radius: 8px;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
    }
    .card h2 {
      font-size: 1rem;
      color: #58a6ff;
      margin-bottom: 1rem;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    textarea {
      width: 100%;
      height: 120px;
      background: #0d1117;
      border: 1px solid #30363d;
      border-radius: 6px;
      color: #c9d1d9;
      font-family: 'Fira Code', 'Cascadia Code', 'Consolas', monospace;
      font-size: 0.9rem;
      padding: 0.8rem;
      resize: vertical;
    }
    textarea:focus {
      outline: none;
      border-color: #58a6ff;
      box-shadow: 0 0 0 2px rgba(88, 166, 255, 0.15);
    }
    button {
      margin-top: 1rem;
      background: #238636;
      color: #fff;
      border: none;
      border-radius: 6px;
      padding: 0.6rem 1.5rem;
      font-size: 0.9rem;
      cursor: pointer;
      font-weight: 500;
    }
    button:hover { background: #2ea043; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .output {
      background: #0d1117;
      border: 1px solid #30363d;
      border-radius: 6px;
      padding: 1rem;
      font-family: 'Fira Code', monospace;
      font-size: 0.85rem;
      white-space: pre-wrap;
      word-break: break-all;
      min-height: 3rem;
      color: #7ee787;
    }
    .output.error-output { color: #f85149; }
    .info-list {
      list-style: none;
      padding: 0;
    }
    .info-list li {
      padding: 0.35rem 0;
      color: #8b949e;
      font-size: 0.85rem;
      border-bottom: 1px solid #21262d;
    }
    .info-list li:last-child { border-bottom: none; }
    .info-list code {
      background: #1a1f2e;
      padding: 0.15rem 0.4rem;
      border-radius: 3px;
      color: #f0883e;
      font-size: 0.8rem;
    }
    .badge {
      display: inline-block;
      background: #da3633;
      color: #fff;
      font-size: 0.7rem;
      padding: 0.15rem 0.5rem;
      border-radius: 10px;
      font-weight: 600;
      text-transform: uppercase;
    }
  
/* ===== Hack The Box theme ===== */
body { background: #0d0d0d !important; color: #d8d8d8 !important; }
h1 { color: #9fef00 !important; }
h2 { color: #e6e6e6 !important; }
code { background: #0d0d0d !important; color: #9fef00 !important; }
label { color: #bfbfbf !important; }

.card { background: #161616 !important; border: 1px solid #262626 !important; }
.card h2 { color: #e6e6e6 !important; }
textarea { background: #0d0d0d !important; border: 1px solid #262626 !important; color: #e6e6e6 !important; }
textarea:focus { border-color: #9fef00 !important; box-shadow: 0 0 0 2px rgba(159, 239, 0, 0.15) !important; }
button { background: #9fef00 !important; color: #0d0d0d !important; border: 0 !important; }
button:hover { background: #7acc00 !important; }
.output { background: #0d0d0d !important; border: 1px solid #262626 !important; color: #9fef00 !important; }
.output.error-output { color: #ff5f56 !important; }
.info-list li { color: #a9a9a9 !important; border-bottom-color: #262626 !important; }
.info-list code { background: #0d0d0d !important; color: #9fef00 !important; }
.badge { background: #ff5f56 !important; color: #0d0d0d !important; font-weight: 700 !important; }

</style>
</head>
<body>
  <header>
    <h1>Hardened JavaScript Evaluator</h1>
    <p>Expressions run in a locked-down <code>vm.runInNewContext</code> sandbox &mdash; <span class="badge">Hard</span></p>
  </header>

  <div class="container">
    <div class="card">
      <h2>Sandbox Details</h2>
      <ul class="info-list">
        <li>Context created with <code>Object.create(null)</code> &mdash; no prototype chain on sandbox</li>
        <li>All exposed functions have <code>.constructor</code> set to <code>undefined</code></li>
        <li><code>Math</code> replaced with a plain frozen object (no prototype)</li>
        <li>Input filter blocks: <code>this.constructor</code>, <code>__proto__</code>, <code>getPrototypeOf</code>, <code>process</code>, <code>require</code></li>
        <li>Object literal results are blocked</li>
        <li>Entire sandbox context is <code>Object.freeze()</code>'d</li>
        <li>Execution timeout: 3 seconds</li>
      </ul>
    </div>

    <div class="card">
      <h2>Evaluate Expression</h2>
      <textarea id="code" placeholder="Enter a JavaScript expression...">Math.sqrt(144) + Math.PI</textarea>
      <button id="run" onclick="runEvaluate()">Run Expression</button>
    </div>

    <div class="card">
      <h2>Output</h2>
      <div class="output" id="output">Waiting for input...</div>
    </div>
  </div>

  <script>
    async function runEvaluate() {
      const code = document.getElementById('code').value;
      const output = document.getElementById('output');
      const btn = document.getElementById('run');
      btn.disabled = true;
      output.textContent = 'Evaluating...';
      output.className = 'output';

      try {
        const resp = await fetch('/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code })
        });
        const data = await resp.json();
        if (data.error) {
          output.textContent = data.error;
          output.className = 'output error-output';
        } else {
          output.textContent = data.result;
          output.className = 'output';
        }
      } catch (e) {
        output.textContent = 'Request failed: ' + e.message;
        output.className = 'output error-output';
      }
      btn.disabled = false;
    }
  </script>
</body>
</html>
`;

server.listen(PORT, () => {
  console.log(`Hardened JS Evaluator (restricted globals) listening on http://localhost:${PORT}`);
});
