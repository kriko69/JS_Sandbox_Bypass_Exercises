'use strict';

const http = require('http');
const esprima = require('esprima');
const staticEval = require('static-eval');

const PORT = Number(process.env.PORT) || 3002;
const MAX_BODY = 64 * 1024;

// Scope del lab, según la página: x = 1, y = 2, name = "test", Math.
// static-eval 0.2.4 no valida propiedades: cualquier valor del scope (strings,
// números, funciones) expone todo su prototipo → cadena .constructor (CVE-2017-16226).
const VARS = { x: 1, y: 2, name: 'test', Math: Math };

const BASE_CSS = [
  'body { font-family: monospace; max-width: 700px; margin: 40px auto; background: #1a1a2e; color: #e0e0e0; padding: 20px; }',
  'h1 { color: #00d4ff; }',
  'form { margin: 20px 0; }',
  'label { display: block; margin-bottom: 8px; color: #aaa; }',
  'input[type=text] { width: 100%; padding: 10px; font-size: 16px; font-family: monospace; background: #16213e; color: #e0e0e0; border: 1px solid #0f3460; box-sizing: border-box; }',
  'button { margin-top: 10px; padding: 10px 20px; background: #0f3460; color: #00d4ff; border: none; cursor: pointer; font-family: monospace; font-size: 14px; }',
  'button:hover { background: #1a4a7a; }',
  '.info { background: #16213e; padding: 15px; border-left: 3px solid #0f3460; margin: 20px 0; }',
  '.info code { color: #00d4ff; }',
].join('');

const RESULT_CSS_OK =
  '.result { background: #16213e; padding: 15px; border-left: 3px solid #00d4ff; margin: 20px 0; color: #00d4ff; font-size: 18px; }';
const RESULT_CSS_UNDEFINED =
  '.result { background: #16213e; padding: 15px; border-left: 3px solid #e94560; margin: 20px 0; }';
const ERROR_CSS =
  '.error { background: #16213e; padding: 15px; border-left: 3px solid #e94560; margin: 20px 0; }';

// Como el lab original: solo se escapan & < > (comillas y apóstrofos crudos).
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const HTB_THEME = `
/* ===== Hack The Box theme ===== */
body { background: #0d0d0d !important; color: #d8d8d8 !important; }
h1 { color: #9fef00 !important; }
h2 { color: #e6e6e6 !important; }
code { background: #0d0d0d !important; color: #9fef00 !important; }
label { color: #bfbfbf !important; }

p { color: #a9a9a9 !important; }
.info { background: #1a1a1a !important; border: 1px solid #262626 !important; color: #a9a9a9 !important; }
.result { background: #101a00 !important; border: 1px solid #9fef00 !important; color: #9fef00 !important; }
.error { background: #1a0f0f !important; border: 1px solid #ff5f56 !important; color: #ff5f56 !important; }
input[type=text], textarea { background: #0d0d0d !important; border: 1px solid #262626 !important; color: #e6e6e6 !important; }
button { background: #9fef00 !important; color: #0d0d0d !important; border: 0 !important; }

`;

function page(title, css, body) {
  return (
    '<!DOCTYPE html><html><head><title>' +
    title +
    '</title><style>' +
    css + HTB_THEME +
    '</style></head><body>' +
    body +
    '</body></html>'
  );
}

function homePage() {
  return page(
    'Expression Evaluator',
    BASE_CSS,
    '<h1>JS Expression Evaluator</h1>' +
      '<p>Enter a JavaScript expression to evaluate. The expression is parsed into an AST and evaluated in a sandboxed scope using <code>static-eval</code>.</p>' +
      '<div class="info"><p>Available variables:</p><ul>' +
      '<li><code>x</code> = 1</li>' +
      '<li><code>y</code> = 2</li>' +
      '<li><code>name</code> = "test"</li>' +
      '<li><code>Math</code> (standard Math object)</li>' +
      '</ul></div>' +
      '<form method="POST" action="/evaluate">' +
      '<label for="expr">Expression:</label>' +
      '<input type="text" id="expr" name="expression" placeholder="x + y * 2" />' +
      '<button type="submit">Evaluate</button>' +
      '</form>'
  );
}

function resultPage(value, expression) {
  return page(
    'Result',
    BASE_CSS + RESULT_CSS_OK,
    '<h1>Result</h1>' +
      '<div class="result"><pre>' +
      String(value) +
      '</pre></div>' +
      '<p>Expression: <code>' +
      escapeHtml(expression) +
      '</code></p>' +
      '<a href="/">Back</a>'
  );
}

function undefinedPage() {
  return page(
    'Result',
    BASE_CSS + RESULT_CSS_UNDEFINED,
    '<h1>Result</h1>' +
      '<div class="result"><p>Expression could not be evaluated (returned undefined). ' +
      'static-eval blocks expressions it considers unsafe.</p></div>' +
      '<a href="/">Back</a>'
  );
}

function errorPage(message) {
  return page(
    'Error',
    BASE_CSS + ERROR_CSS,
    '<h1>Error</h1><div class="error"><pre>' +
      escapeHtml(message) +
      '</pre></div><a href="/">Back</a>'
  );
}

function sendHtml(res, html) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url.split('?')[0] === '/') {
    sendHtml(res, homePage());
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
        sendHtml(res, errorPage('Payload too large'));
        return;
      }
      const expression = new URLSearchParams(body).get('expression') || '';
      try {
        // Igual que el lab: se pasa el ExpressionStatement a static-eval;
        // con un `var` (sin .expression) revienta con TypeError, como el original.
        const ast = esprima.parse(expression);
        const value = staticEval(ast.body[0].expression, VARS);
        sendHtml(res, value === undefined ? undefinedPage() : resultPage(value, expression));
      } catch (err) {
        sendHtml(res, errorPage(err.message));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`static-eval 0.2.4 (CVE-2017-16226) listening on http://localhost:${PORT}`);
});
