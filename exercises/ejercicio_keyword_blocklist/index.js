'use strict';

const http = require('http');

const PORT = Number(process.env.PORT) || 3006;
const MAX_BODY = 64 * 1024;

// En el orden de la lista del lab: se reporta la PRIMERA keyword que matchea
// (por eso `child_process` reporta "process", que va antes en la lista).
// Case-sensitive y substring simple, sobre el input en crudo.
const BLOCKLIST = [
  'process',
  'require',
  'child_process',
  'exec',
  'spawn',
  'mainModule',
  'Function',
  'eval',
  'constructor',
];

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&#34;')
    .replace(/'/g, '&#39;');
}

function evaluate(expression) {
  for (const keyword of BLOCKLIST) {
    if (expression.includes(keyword)) {
      return `<div class="result error"><strong>Error:</strong> Blocked: input contains forbidden keyword &#34;${keyword}&#34;</div>`;
    }
  }
  try {
    const value = eval(expression);
    return `<div class="result success"><strong>Result:</strong> ${escapeHtml(String(value))}</div>`;
  } catch (err) {
    return `<div class="result error"><strong>Error:</strong> Evaluation error: ${escapeHtml(err.message)}</div>`;
  }
}

const CSS = `
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: #1a1a2e; color: #e0e0e0; min-height: 100vh; display: flex; align-items: center; justify-content: center; }
    .container { background: #16213e; border-radius: 12px; padding: 40px; max-width: 700px; width: 90%; box-shadow: 0 8px 32px rgba(0,0,0,0.3); }
    h1 { color: #00d4ff; margin-bottom: 8px; font-size: 1.6rem; }
    .subtitle { color: #888; margin-bottom: 24px; font-size: 0.9rem; }
    form { display: flex; flex-direction: column; gap: 12px; }
    label { font-weight: 600; color: #ccc; }
    textarea { width: 100%; padding: 12px; border: 1px solid #333; border-radius: 6px; background: #0f0f23; color: #e0e0e0; font-family: 'Courier New', monospace; font-size: 14px; resize: vertical; min-height: 80px; }
    textarea:focus { outline: none; border-color: #00d4ff; }
    button { padding: 12px 24px; background: #00d4ff; color: #1a1a2e; border: none; border-radius: 6px; font-weight: 700; font-size: 1rem; cursor: pointer; transition: background 0.2s; }
    button:hover { background: #00b8d9; }
    .result { margin-top: 20px; padding: 16px; border-radius: 6px; font-family: 'Courier New', monospace; word-break: break-all; }
    .result.success { background: #0a2e1a; border: 1px solid #2ecc71; color: #2ecc71; }
    .result.error { background: #2e0a0a; border: 1px solid #e74c3c; color: #e74c3c; }
    .info { margin-top: 24px; padding: 16px; background: #1a1a3e; border-radius: 6px; border: 1px solid #333; }
    .info h3 { color: #00d4ff; margin-bottom: 8px; font-size: 0.95rem; }
    .info p { color: #999; font-size: 0.85rem; line-height: 1.5; }
    .info code { background: #0f0f23; padding: 2px 6px; border-radius: 3px; color: #e74c3c; }
`;

function renderPage(expression, resultHtml) {
  const echo = expression === null ? '' : escapeHtml(expression);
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
    <p class="subtitle">Enter a JavaScript expression to evaluate. A keyword blocklist prevents dangerous operations.</p>

    <form method="POST" action="/evaluate">
      <label for="expression">Expression:</label>
      <textarea id="expression" name="expression" placeholder='Try: 2 + 2, Math.sqrt(16), "hello".toUpperCase()'>${echo}</textarea>
      <button type="submit">Evaluate</button>
    </form>
    ${resultHtml}
    <div class="info">
      <h3>Security</h3>
      <p>The following keywords are blocked: <code>process</code>, <code>require</code>, <code>child_process</code>, <code>exec</code>, <code>spawn</code>, <code>mainModule</code>, <code>Function</code>, <code>eval</code>, <code>constructor</code>. Inputs containing any of these words will be rejected.</p>
    </div>
  </div>
</body>
</html>
`;
}

const server = http.createServer((req, res) => {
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
      const expression = overflow ? '' : new URLSearchParams(body).get('expression') || '';
      const resultHtml = overflow
        ? '<div class="result error"><strong>Error:</strong> Payload too large</div>'
        : evaluate(expression);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderPage(overflow ? '' : expression, resultHtml));
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`JS Expression Evaluator (keyword blocklist) listening on http://localhost:${PORT}`);
});
