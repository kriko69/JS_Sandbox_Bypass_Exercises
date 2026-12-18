'use strict';

const http = require('http');
const esprima = require('esprima');

const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 64 * 1024;

// Restricted evaluation context, igual que el ejercicio original.
const CONTEXT = { x: 1, name: 'test' };

// Source de la expression en curso: los bodies de funciones se extraen de
// aquí por offset (esprima con `range: true`).
let currentSource = '';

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

// Compila el body de una FunctionExpression/ArrowFunctionExpression con
// new Function(). VULNERABILIDAD: el body corre en scope global, fuera de
// las restricciones de acceso a propiedades del evaluador.
function compileFunctionBody(node) {
  const params = node.params.map((p) => {
    if (p.type !== 'Identifier') throw new Error('Unsupported parameter pattern');
    return p.name;
  });
  const [start, end] = node.body.range;
  const bodySource = currentSource.slice(start, end);
  const body = node.body.type === 'BlockStatement' ? bodySource : `return (${bodySource});`;
  return new Function(...params, body);
}

function evaluateNode(node, scope) {
  switch (node.type) {
    case 'Literal':
      return node.value;

    case 'Identifier':
      if (Object.prototype.hasOwnProperty.call(scope, node.name)) return scope[node.name];
      throw new Error(`Undefined variable: ${node.name}`);

    case 'TemplateLiteral': {
      let out = '';
      for (let i = 0; i < node.quasis.length; i++) {
        out += node.quasis[i].value.cooked;
        if (i < node.expressions.length) out += String(evaluateNode(node.expressions[i], scope));
      }
      return out;
    }

    case 'BinaryExpression': {
      const op = BINARY_OPS[node.operator];
      if (!op) throw new Error(`Unsupported operator: ${node.operator}`);
      return op(evaluateNode(node.left, scope), evaluateNode(node.right, scope));
    }

    case 'LogicalExpression': {
      const left = evaluateNode(node.left, scope);
      if (node.operator === '&&') return left && evaluateNode(node.right, scope);
      if (node.operator === '||') return left || evaluateNode(node.right, scope);
      throw new Error(`Unsupported operator: ${node.operator}`);
    }

    case 'UnaryExpression': {
      const arg = evaluateNode(node.argument, scope);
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
      return evaluateNode(node.test, scope)
        ? evaluateNode(node.consequent, scope)
        : evaluateNode(node.alternate, scope);

    case 'SequenceExpression':
      return node.expressions.reduce((acc, expr) => evaluateNode(expr, scope), undefined);

    case 'ArrayExpression':
      return node.elements.map((el) => (el === null ? undefined : evaluateNode(el, scope)));

    case 'ObjectExpression': {
      const obj = {};
      for (const prop of node.properties) {
        if (prop.type !== 'Property') throw new Error('Object spread is not supported');
        const key = prop.computed
          ? evaluateNode(prop.key, scope)
          : prop.key.type === 'Identifier'
            ? prop.key.name
            : String(prop.key.value);
        obj[key] = evaluateNode(prop.value, scope);
      }
      return obj;
    }

    case 'MemberExpression': {
      const obj = evaluateNode(node.object, scope);
      // La defensa del ejercicio: sin acceso a propiedades sobre funciones.
      if (typeof obj === 'function') throw new Error('Property access on functions is blocked');
      const key = node.computed ? evaluateNode(node.property, scope) : node.property.name;
      return obj[key];
    }

    case 'CallExpression': {
      const callee = evaluateNode(node.callee, scope);
      if (typeof callee !== 'function') throw new Error('Expression is not callable');
      const args = node.arguments.map((a) => evaluateNode(a, scope));
      return callee(...args);
    }

    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      return compileFunctionBody(node);

    default:
      throw new Error(`Unsupported syntax: ${node.type}`);
  }
}

function evaluate(expression) {
  currentSource = expression;
  const ast = esprima.parseScript(expression, { range: true });
  if (ast.body.length !== 1 || ast.body[0].type !== 'ExpressionStatement') {
    throw new Error('Enter a single JavaScript expression');
  }
  return String(evaluateNode(ast.body[0].expression, CONTEXT));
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
    .hero { text-align: center; padding: 2rem 1rem 0.5rem; }
    .hero h1 { margin: 0; font-size: 2rem; }
    .hero p { color: #8ecae6; margin: 0.4rem 0 0; }
    .container { max-width: 860px; margin: 0 auto; padding: 1rem; }
    .card { background: #1b263b; border: 1px solid #415a77; border-radius: 8px; padding: 1rem 1.25rem; margin-bottom: 1rem; }
    .card h2 { margin-top: 0; font-size: 1.1rem; }
    code { background: #0d1b2a; padding: 0 0.3em; border-radius: 4px; }
    input[type=text] { width: 100%; box-sizing: border-box; padding: 0.6rem; border: 1px solid #415a77; border-radius: 6px; background: #0d1b2a; color: #e0e1dd; font-family: monospace; }
    button { padding: 0.6rem 1.2rem; border: 0; border-radius: 6px; background: #415a77; color: #fff; cursor: pointer; margin-top: 0.6rem; }
    .result-box { font-family: monospace; white-space: pre-wrap; background: #0d1b2a; border-radius: 6px; padding: 0.75rem; margin-top: 0.75rem; }
    .error { color: #e63946; }
    .success { color: #2a9d8f; }
    .instructions { line-height: 1.5; }
  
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
  <div class="hero">
    <h1>JS Expression Evaluator</h1>
    <p>Static-Eval: Function Property Access Blocked</p>
  </div>

  <div class="container">
    <div class="card">
      <h2>Instructions</h2>
      <div class="instructions">
        Enter a JavaScript expression below to evaluate it on the server.<br>
        The expression is parsed into an AST with <code>esprima</code> and evaluated using a safe evaluator inspired by <code>static-eval</code>.<br>
        Property access on functions is blocked to prevent constructor chain attacks.<br>
        Your goal: achieve command execution on the server (run <code>id</code>).
      </div>
    </div>

    <div class="card">
      <h2>Evaluate Expression</h2>
      <form id="evalForm">
        <div class="form-group">
          <input type="text" class="form-control" id="expression" name="expression"
                 placeholder='Try: 1 + 2, x + 3, name.length' autocomplete="off">
        </div>
        <button type="submit" class="btn btn-primary">Evaluate</button>
      </form>
      <div id="result"></div>
    </div>

    <div class="card">
      <h2>How It Works</h2>
      <div class="instructions">
        The server parses your expression into an AST using <code>esprima</code>.<br>
        The AST is walked and evaluated against a restricted context: <code>{ x: 1, name: "test" }</code>.<br>
        Property access on functions is blocked to prevent attacks like <code>"".sub.constructor</code>.<br>
        The result is returned as a string.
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
            resultDiv.innerHTML = '<div class="result-box success">' + escapeHtml(data.result) + '</div>';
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
        sendJson(res, 200, { result: evaluate(expression) });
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
  console.log(`JS Expression Evaluator listening on http://localhost:${PORT}`);
});
