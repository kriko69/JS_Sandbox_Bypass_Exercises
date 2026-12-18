'use strict';

const http = require('http');
const esprima = require('esprima');

const PORT = Number(process.env.PORT) || 3001;
const MAX_BODY = 64 * 1024;

// Scope restringido, igual que el lab original.
const CONTEXT = { x: 1, name: 'test' };

const BINARY_OPS = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '%': (a, b) => a % b,
  '**': (a, b) => a ** b,
  '==': (a, b) => a == b,
  '!=': (a, b) => a != b,
  '===': (a, b) => a === b,
  '!==': (a, b) => a !== b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '<<': (a, b) => a << b,
  '>>': (a, b) => a >> b,
  '>>>': (a, b) => a >>> b,
  '&': (a, b) => a & b,
  '|': (a, b) => a | b,
  '^': (a, b) => a ^ b,
  in: (a, b) => a in b,
  instanceof: (a, b) => a instanceof b,
};

// Señal interna para simular `return` dentro del walker de statements.
class ReturnSignal {
  constructor(value) {
    this.value = value;
  }
}

function lookup(scope, name) {
  for (let s = scope; s; s = Object.getPrototypeOf(s)) {
    if (Object.prototype.hasOwnProperty.call(s, name)) return s[name];
  }
  throw new Error(`Undefined variable: ${name}`);
}

// Vincula un patrón de parámetro/destructuring al scope con el valor real.
function bindPattern(pattern, value, scope) {
  switch (pattern.type) {
    case 'Identifier':
      scope[pattern.name] = value;
      break;
    case 'ObjectPattern':
      for (const prop of pattern.properties) {
        if (prop.type !== 'Property') throw new Error('Unsupported parameter pattern');
        if (prop.computed) throw new Error('Computed keys in patterns are not supported');
        const key = prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value);
        bindPattern(prop.value, value[key], scope);
      }
      break;
    case 'ArrayPattern':
      pattern.elements.forEach((el, i) => {
        if (el !== null) bindPattern(el, value[i], scope);
      });
      break;
    default:
      throw new Error('Unsupported parameter pattern');
  }
}

function normalizeBody(body) {
  return body.type === 'BlockStatement'
    ? body.body
    : [{ type: 'ExpressionStatement', expression: body }];
}

function runBody(stmts, scope, checking) {
  try {
    for (const stmt of stmts) execStatement(stmt, scope, checking);
  } catch (sig) {
    if (sig instanceof ReturnSignal) return sig.value;
    throw sig;
  }
  return undefined;
}

function execStatement(stmt, scope, checking) {
  switch (stmt.type) {
    case 'EmptyStatement':
      return;
    case 'ExpressionStatement':
      evaluateNode(stmt.expression, scope, checking);
      return;
    case 'ReturnStatement':
      throw new ReturnSignal(stmt.argument ? evaluateNode(stmt.argument, scope, checking) : undefined);
    case 'BlockStatement':
      for (const inner of stmt.body) execStatement(inner, scope, checking);
      return;
    case 'VariableDeclaration':
      for (const d of stmt.declarations) {
        bindPattern(d.id, d.init ? evaluateNode(d.init, scope, checking) : undefined, scope);
      }
      return;
    case 'IfStatement':
      if (evaluateNode(stmt.test, scope, checking)) {
        execStatement(stmt.consequent, scope, checking);
      } else if (stmt.alternate) {
        execStatement(stmt.alternate, scope, checking);
      }
      return;
    default:
      throw new Error(`Unsupported syntax: ${stmt.type}`);
  }
}

// Define una función desde su AST: fase 1 pre-análisis, fase 2 call-time.
function defineFunction(node, scope) {
  // Fase 1 — pre-análisis en el momento de DEFINICIÓN, checking=true.
  const analysisScope = Object.create(scope);
  for (const p of node.params) {
    // Solo los parámetros Identifier se nulan. ObjectPattern/ArrayPattern no
    // se tocan: sus nombres resuelven del scope externo durante el análisis.
    // Ese es el gap que explota el ejercicio.
    if (p.type === 'Identifier') analysisScope[p.name] = null;
  }
  runBody(normalizeBody(node.body), analysisScope, true);

  // Fase 2 — ejecución en CALL-TIME: checking=false y valores reales.
  return function sandboxFunction(...args) {
    const callScope = Object.create(scope);
    node.params.forEach((p, i) => bindPattern(p, args[i], callScope));
    return runBody(normalizeBody(node.body), callScope, false);
  };
}

function evaluateNode(node, scope, checking) {
  switch (node.type) {
    case 'Literal':
      return node.value;

    case 'Identifier':
      return lookup(scope, node.name);

    case 'TemplateLiteral': {
      let out = '';
      for (let i = 0; i < node.quasis.length; i++) {
        out += node.quasis[i].value.cooked;
        if (i < node.expressions.length) out += String(evaluateNode(node.expressions[i], scope, checking));
      }
      return out;
    }

    case 'BinaryExpression': {
      const op = BINARY_OPS[node.operator];
      if (!op) throw new Error(`Unsupported operator: ${node.operator}`);
      return op(evaluateNode(node.left, scope, checking), evaluateNode(node.right, scope, checking));
    }

    case 'LogicalExpression': {
      const left = evaluateNode(node.left, scope, checking);
      if (node.operator === '&&') return left && evaluateNode(node.right, scope, checking);
      if (node.operator === '||') return left || evaluateNode(node.right, scope, checking);
      throw new Error(`Unsupported operator: ${node.operator}`);
    }

    case 'UnaryExpression': {
      const arg = evaluateNode(node.argument, scope, checking);
      switch (node.operator) {
        case '!': return !arg;
        case '-': return -arg;
        case '+': return +arg;
        case '~': return ~arg;
        case 'typeof': return typeof arg;
        case 'void': return void arg;
        default: throw new Error(`Unsupported operator: ${node.operator}`);
      }
    }

    case 'ConditionalExpression':
      return evaluateNode(node.test, scope, checking)
        ? evaluateNode(node.consequent, scope, checking)
        : evaluateNode(node.alternate, scope, checking);

    case 'SequenceExpression':
      return node.expressions.reduce((acc, expr) => evaluateNode(expr, scope, checking), undefined);

    case 'ArrayExpression':
      return node.elements.map((el) => (el === null ? undefined : evaluateNode(el, scope, checking)));

    case 'ObjectExpression': {
      const obj = {};
      for (const prop of node.properties) {
        if (prop.type !== 'Property') throw new Error('Object spread is not supported');
        const key = prop.computed
          ? evaluateNode(prop.key, scope, checking)
          : prop.key.type === 'Identifier'
            ? prop.key.name
            : String(prop.key.value);
        obj[key] = evaluateNode(prop.value, scope, checking);
      }
      return obj;
    }

    case 'MemberExpression': {
      const obj = evaluateNode(node.object, scope, checking);
      // La defensa: acceso a propiedades sobre funciones solo con checking.
      if (checking && typeof obj === 'function') throw new Error('Property access on functions is blocked');
      const key = node.computed ? evaluateNode(node.property, scope, checking) : node.property.name;
      return obj[key];
    }

    case 'CallExpression': {
      const callee = evaluateNode(node.callee, scope, checking);
      if (typeof callee !== 'function') throw new Error('Expression is not callable');
      const args = node.arguments.map((a) => evaluateNode(a, scope, checking));
      return callee(...args);
    }

    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      return defineFunction(node, scope);

    default:
      throw new Error(`Unsupported syntax: ${node.type}`);
  }
}

function evaluate(expression) {
  const ast = esprima.parseScript(expression);
  if (ast.body.length !== 1 || ast.body[0].type !== 'ExpressionStatement') {
    throw new Error('Enter a single JavaScript expression');
  }
  const scope = Object.create(CONTEXT);
  return String(evaluateNode(ast.body[0].expression, scope, true));
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&#34;')
    .replace(/'/g, '&#39;');
}

function renderPage({ expression = '', result = null, error = null } = {}) {
  let resultBox = '';
  if (error !== null) {
    resultBox = `<div class="result-box error"><strong>Error:</strong> ${escapeHtml(error)}</div>`;
  } else if (result !== null) {
    resultBox = `<div class="result-box success"><strong>Result:</strong> ${escapeHtml(result)}</div>`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>JS Expression Evaluator</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
      background: #0d1117;
      color: #c9d1d9;
      min-height: 100vh;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      padding: 60px 20px;
    }

    .container {
      width: 100%;
      max-width: 680px;
    }

    h1 {
      font-size: 1.6rem;
      color: #58a6ff;
      margin-bottom: 8px;
    }

    .subtitle {
      color: #8b949e;
      font-size: 0.95rem;
      margin-bottom: 24px;
    }

    .info-box {
      background: #161b22;
      border: 1px solid #30363d;
      border-radius: 6px;
      padding: 16px;
      margin-bottom: 24px;
      font-size: 0.9rem;
      line-height: 1.6;
    }

    .info-box code {
      font-family: 'Fira Code', 'Consolas', monospace;
      background: #0d1117;
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 0.85rem;
      color: #79c0ff;
    }

    form {
      margin-bottom: 24px;
    }

    label {
      display: block;
      font-size: 0.9rem;
      font-weight: 600;
      margin-bottom: 8px;
      color: #c9d1d9;
    }

    textarea {
      width: 100%;
      min-height: 100px;
      padding: 12px;
      background: #0d1117;
      border: 1px solid #30363d;
      border-radius: 6px;
      color: #c9d1d9;
      font-family: 'Fira Code', 'Consolas', monospace;
      font-size: 0.9rem;
      resize: vertical;
      margin-bottom: 12px;
    }

    textarea:focus {
      outline: none;
      border-color: #58a6ff;
      box-shadow: 0 0 0 3px rgba(88, 166, 225, 0.15);
    }

    button {
      background: #238636;
      color: #fff;
      border: 1px solid rgba(240, 246, 252, 0.1);
      padding: 8px 20px;
      border-radius: 6px;
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
    }

    button:hover {
      background: #2ea043;
    }

    .result-box {
      padding: 16px;
      border-radius: 6px;
      font-family: 'Fira Code', 'Consolas', monospace;
      font-size: 0.9rem;
      word-break: break-all;
      white-space: pre-wrap;
    }

    .result-box.success {
      background: #0d2818;
      border: 1px solid #238636;
      color: #3fb950;
    }

    .result-box.error {
      background: #2d1215;
      border: 1px solid #da3633;
      color: #f85149;
    }

    .vars {
      margin-top: 4px;
      color: #8b949e;
      font-size: 0.85rem;
      font-family: 'Fira Code', 'Consolas', monospace;
    }
  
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
    <p class="subtitle">Safe expression evaluation with AST-based sandboxing</p>

    <div class="info-box">
      <p>
        This evaluator parses your input into an Abstract Syntax Tree (AST)
        using <code>esprima</code> and interprets it within a restricted scope.
        Member access on functions is blocked to prevent constructor chain attacks.
        Function bodies are pre-analyzed at definition time with parameters set
        to <code>null</code> to catch deferred exploits.
      </p>
      <p class="vars">Available variables: <code>x = 1</code>, <code>name = "test"</code></p>
    </div>

    <form method="POST" action="/evaluate">
      <label for="expression">Expression</label>
      <textarea id="expression" name="expression"
        placeholder="Try: x + 1, name.length, (x > 0) ? 'positive' : 'negative'">${escapeHtml(expression)}</textarea>
      <button type="submit">Evaluate</button>
    </form>

    ${resultBox}
  </div>
</body>
</html>
`;
}

function parseExpression(contentType, body) {
  if (contentType.includes('application/json')) {
    const parsed = JSON.parse(body || '{}');
    if (typeof parsed.expression !== 'string') throw new Error('Missing "expression" string');
    return parsed.expression;
  }
  const expr = new URLSearchParams(body).get('expression');
  if (expr === null) throw new Error('Missing "expression" string');
  return expr;
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url.split('?')[0] === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderPage());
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
      const render = (props) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderPage(props));
      };
      if (overflow) {
        render({ error: 'Payload too large' });
        return;
      }
      let expression;
      try {
        expression = parseExpression(req.headers['content-type'] || '', body);
      } catch (err) {
        render({ error: err.message });
        return;
      }
      try {
        render({ expression, result: evaluate(expression) });
      } catch (err) {
        render({ expression, error: err.message });
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`JS Expression Evaluator (two-phase) listening on http://localhost:${PORT}`);
});
