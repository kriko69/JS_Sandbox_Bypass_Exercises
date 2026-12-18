// Sin 'use strict', igual que el app.js original (CommonJS sloppy): el eval
// debe heredar modo sloppy para que asignaciones a variables no declaradas
// (`({ constructor: F } = "")`) creen la variable en vez de lanzar
// ReferenceError — es lo que permite el payload de destructuring.
const http = require('http');
const acorn = require('acorn');
const walk = require('acorn-walk');

const PORT = Number(process.env.PORT) || 3008;
const MAX_BODY = 64 * 1024;

// Flag por defecto, igual que el Dockerfile y test.sh del lab.
if (!process.env.PTLAB_KEY) {
  process.env.PTLAB_KEY = 'PentesterLabJsSandbox2026';
}

// Blocklisted property names — these are blocked when accessed via dot notation
const BLOCKED_PROPERTIES = [
  'constructor', '__proto__', 'prototype',
  'process', 'require', 'mainModule',
  'exec', 'execSync', 'spawn', 'spawnSync',
];

// Blocklisted identifiers — these cannot appear as standalone names
const BLOCKED_IDENTIFIERS = ['process', 'require', 'eval', 'Function'];

/**
 * Walk the AST and reject expressions that reference dangerous globals
 * or access dangerous properties. El hueco: MemberExpression solo mira
 * `node.property.name` — las propiedades computed (obj["x"]) tienen un
 * Literal, cuyo `.name` es undefined, y pasan sin chequeo.
 */
function validateAST(ast) {
  const violations = [];

  walk.simple(ast, {
    Identifier(node) {
      if (BLOCKED_IDENTIFIERS.includes(node.name)) {
        violations.push(`Blocked identifier: "${node.name}"`);
      }
    },

    MemberExpression(node) {
      if (node.property && node.property.name &&
          BLOCKED_PROPERTIES.includes(node.property.name)) {
        violations.push(`Blocked property access: ".${node.property.name}"`);
      }
    },

    CallExpression(node) {
      if (node.callee && node.callee.type === 'Identifier') {
        const name = node.callee.name;
        if (name === 'require' || name === 'eval') {
          violations.push(`Blocked function call: "${name}()"`);
        }
      }
    },
  });

  return violations;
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

// Réplica de views/index.ejs con sus condicionales (los tag-lines de ejs
// dejan su indentación + salto de línea, igual que aquí).
function renderPage({ result = null, error = null, expression = '' } = {}) {
  const resultBlock =
    result !== null
      ? `    \n      <div class="output result"><strong>Result:</strong> ${ejsEscape(result)}</div>\n    \n`
      : '    \n';
  const errorBlock =
    error !== null
      ? `    \n      <div class="output error"><strong>Error:</strong> ${ejsEscape(error)}</div>\n    \n`
      : '    \n';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JS Expression Evaluator — AST Sandbox</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      background: #1a1a2e;
      color: #eee;
      min-height: 100vh;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .container {
      background: #16213e;
      border-radius: 8px;
      padding: 2rem;
      width: 90%;
      max-width: 700px;
      box-shadow: 0 4px 24px rgba(0,0,0,0.4);
    }
    h1 {
      text-align: center;
      margin-bottom: 0.5rem;
      color: #e94560;
    }
    .subtitle {
      text-align: center;
      color: #888;
      margin-bottom: 1.5rem;
      font-size: 0.9rem;
    }
    form { display: flex; flex-direction: column; gap: 1rem; }
    label { font-weight: bold; color: #ccc; }
    textarea {
      width: 100%;
      padding: 0.75rem;
      border: 1px solid #333;
      border-radius: 4px;
      background: #0f3460;
      color: #eee;
      font-family: 'Courier New', monospace;
      font-size: 0.95rem;
      resize: vertical;
      min-height: 80px;
    }
    textarea:focus { outline: none; border-color: #e94560; }
    button {
      padding: 0.75rem 1.5rem;
      background: #e94560;
      color: #fff;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 1rem;
      font-weight: bold;
    }
    button:hover { background: #c73652; }
    .output {
      margin-top: 1.5rem;
      padding: 1rem;
      border-radius: 4px;
      font-family: 'Courier New', monospace;
      white-space: pre-wrap;
      word-break: break-all;
    }
    .result { background: #1a3a1a; border: 1px solid #2d6b2d; color: #7fff7f; }
    .error { background: #3a1a1a; border: 1px solid #6b2d2d; color: #ff7f7f; }
    .info {
      margin-top: 1.5rem;
      padding: 1rem;
      background: #0f3460;
      border-radius: 4px;
      font-size: 0.85rem;
      color: #aaa;
      line-height: 1.6;
    }
    .info code {
      background: #1a1a2e;
      padding: 0.15rem 0.4rem;
      border-radius: 3px;
      color: #e94560;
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
    <p class="subtitle">AST-validated sandbox &mdash; expressions are parsed and checked before evaluation</p>

    <form method="POST" action="/evaluate">
      <label for="expression">JavaScript Expression:</label>
      <textarea id="expression" name="expression" placeholder='Try: 2 + 2, Math.sqrt(16), [1,2,3].map(x => x * 2)'>${ejsEscape(expression)}</textarea>
      <button type="submit">Evaluate</button>
    </form>

${resultBlock}
${errorBlock}
    <div class="info">
      <strong>Security:</strong> Your input is parsed into an AST using <code>acorn</code> and walked to detect dangerous patterns.<br>
      Blocked identifiers: <code>process</code>, <code>require</code>, <code>eval</code>, <code>Function</code><br>
      Blocked property access: <code>constructor</code>, <code>__proto__</code>, <code>prototype</code>, <code>process</code>, <code>require</code>, <code>mainModule</code>, <code>exec</code>, <code>execSync</code>, <code>spawn</code>, <code>spawnSync</code>
    </div>
  </div>
</body>
</html>
`;
}

// Eval en un arrow al top-level del módulo: `this` = module.exports = {},
// igual que en el lab (de ahí que `this` devuelva "[object Object]").
const evaluate = (expression) => {
  if (!expression || typeof expression !== 'string') {
    return { error: 'Please provide an expression.' };
  }
  if (expression.length > 500) {
    return { error: 'Expression too long (max 500 characters).' };
  }
  try {
    const ast = acorn.parse(expression, { ecmaVersion: 2020, sourceType: 'script' });
    const violations = validateAST(ast);
    if (violations.length > 0) {
      return { error: `Security violation detected:\n${violations.join('\n')}` };
    }
    const result = eval(expression);
    return { result: result !== undefined ? String(result) : 'undefined' };
  } catch (err) {
    return { error: `Error: ${err.message}` };
  }
};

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
        sendPage({ error: 'Expression too long (max 500 characters).' });
        return;
      }
      let expression;
      try {
        expression = parseExpression(req.headers['content-type'] || '', body);
      } catch (err) {
        expression = undefined;
      }
      sendPage({ ...evaluate(expression), expression: typeof expression === 'string' ? expression : '' });
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`JS Expression Evaluator (AST sandbox) listening on http://localhost:${PORT}`);
});
