'use strict';
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, 'exercises');
const M = {
  1: ['ejercicio_prototype1', 3003],
  2: ['ejercicio_function_constructor', 3004],
  3: ['ejercicio_simple_eval', 3005],
  4: ['ejercicio_keyword_blocklist', 3006],
  5: ['ejercicio_regex_filter', 3007],
  6: ['ejercicio_AST_Filtering', 3008],
  7: ['ejercicio_type_confusion', 3009],
  8: ['ejercicio_vm_runInNewContext_empty', 3010],
  9: ['ejercicio_vm_null_prototype', 3011],
  10: ['ejercicio_vm_restricted_globals', 3012],
  11: ['ejercicio_CVE_2017_16226', 3002],
  12: ['ejercicio_anonymous_function', 3000],
  13: ['ejercicio_desestructuracion', 3001],
};
const last = {};
function probe(p) {
  return new Promise((r) => {
    const q = http.get({ host: '127.0.0.1', port: p, path: '/', timeout: 400 }, (s) => { s.resume(); r(true); });
    q.on('timeout', () => { q.destroy(); r(false); });
    q.on('error', () => r(false));
  });
}
function spawnUp(n) {
  const e = M[n];
  const now = Date.now();
  if (last[n] && now - last[n] < 8000) return;
  last[n] = now;
  try {
    const c = spawn('node', [path.join(ROOT, e[0], 'index.js')], { detached: true, stdio: 'ignore', env: Object.assign({}, process.env, { PORT: String(e[1]) }) });
    c.on('error', () => {});
    c.unref();
  } catch (err) {}
}
function rewrite(b, p) {
  return b.replace(/(["'])\/evaluate/g, '$1' + p + '/evaluate')
    .replace(/(["'])\/eval/g, '$1' + p + '/eval')
    .replace(/href="\//g, 'href="' + p + '/');
}
async function handle(req, res, u) {
  const m = u.pathname.match(/^\/level\/(\d+)(\/.*)?$/);
  if (!m) return false;
  const n = Number(m[1]);
  const e = M[n];
  if (!e) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Nivel no encontrado');
    return true;
  }
  let up = await probe(e[1]);
  if (!up) {
    spawnUp(n);
    for (let i = 0; i < 24 && !up; i++) {
      await new Promise((r) => setTimeout(r, 150));
      up = await probe(e[1]);
    }
  }
  if (!up) {
    res.writeHead(503, { 'Content-Type': 'text/plain' });
    res.end('No se pudo iniciar el ejercicio');
    return true;
  }
  const prefix = '/level/' + n;
  const target = http.request({
    host: '127.0.0.1', port: e[1], method: req.method,
    path: (m[2] || '/') + u.search,
    headers: Object.assign({}, req.headers, { host: '127.0.0.1:' + e[1] }),
  }, (up2) => {
    const ct = String(up2.headers['content-type'] || '');
    if (ct.includes('text/html')) {
      const chunks = [];
      up2.on('data', (c) => chunks.push(c));
      up2.on('end', () => {
        const body = rewrite(Buffer.concat(chunks).toString('utf8'), prefix);
        const headers = Object.assign({}, up2.headers);
        delete headers['content-length'];
        headers['content-length'] = Buffer.byteLength(body);
        res.writeHead(up2.statusCode || 200, headers);
        res.end(body);
      });
    } else {
      res.writeHead(up2.statusCode || 200, up2.headers);
      up2.pipe(res);
    }
  });
  target.on('error', (err) => {
    res.writeHead(502, { 'Content-Type': 'text/plain' });
    res.end('Bad gateway: ' + err.message);
  });
  req.pipe(target);
  return true;
}
module.exports = { handle };
