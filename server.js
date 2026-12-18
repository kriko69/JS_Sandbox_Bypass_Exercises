'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = path.join(__dirname, 'exercises');

// Orden exacto de niveles del curso.
const LEVELS = [
  { n: 1,  dir: 'ejercicio_prototype1',              port: 3003, title: 'Prototype Chain Navigation',        desc: 'Cadena de prototipos hasta el constructor Function' },
  { n: 2,  dir: 'ejercicio_function_constructor',    port: 3004, title: 'Sandboxed Expression Evaluation',   desc: 'Globals saneados con shadowing; escape via this' },
  { n: 3,  dir: 'ejercicio_simple_eval',             port: 3005, title: 'From Sandbox Escape to RCE',        desc: 'eval() directo con acceso completo al runtime' },
  { n: 4,  dir: 'ejercicio_keyword_blocklist',       port: 3006, title: 'Keyword Blocklist',                 desc: 'Filtro de substrings: unicode y concatenacion' },
  { n: 5,  dir: 'ejercicio_regex_filter',            port: 3007, title: 'Keyword & Concatenation Filter',    desc: 'Regex anti-concatenacion: comillas mixtas y parentesis' },
  { n: 6,  dir: 'ejercicio_AST_Filtering',           port: 3008, title: 'AST Sandbox',                       desc: 'acorn + acorn-walk: computed properties sin chequear' },
  { n: 7,  dir: 'ejercicio_type_confusion',          port: 3009, title: 'Type Confusion Bypass',             desc: 'sanitize() solo en strings; arrays sin filtrar' },
  { n: 8,  dir: 'ejercicio_vm_runInNewContext_empty', port: 3010, title: 'vm: contexto vacio',               desc: 'runInNewContext({}) con this.constructor abierto' },
  { n: 9,  dir: 'ejercicio_vm_null_prototype',       port: 3011, title: 'vm: null prototype',                desc: 'constructor sellado; puente por utilidades del host' },
  { n: 10, dir: 'ejercicio_vm_restricted_globals',   port: 3012, title: 'vm: globals restringidos',          desc: 'wrapFunction + filtro de input; Math.sqrt sin envolver', hard: true },
  { n: 11, dir: 'ejercicio_CVE_2017_16226',          port: 3002, title: 'CVE-2017-16226 · static-eval 0.2.4', desc: 'constructor chain en static-eval sin parchear' },
  { n: 12, dir: 'ejercicio_anonymous_function',      port: 3000, title: 'FunctionExpression Sandbox',        desc: 'Bodies compilados con new Function()' },
  { n: 13, dir: 'ejercicio_desestructuracion',       port: 3001, title: 'static-eval 2.x ObjectPattern',     desc: 'Pre-analisis de bodies con gap de destructuring' },
];

const proxy = require('./proxy');const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const lastSpawn = new Map();
const SPAWN_COOLDOWN_MS = 8000;

function probe(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/', timeout: 400 }, (res) => {
      res.resume();
      resolve(true);
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

function ensureUp(level) {
  const now = Date.now();
  if (now - (lastSpawn.get(level.port) || 0) < SPAWN_COOLDOWN_MS) return;
  lastSpawn.set(level.port, now);
  try {
    const child = spawn('node', [path.join(ROOT, level.dir, 'index.js')], {
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, PORT: String(level.port) },
    });
    child.on('error', () => {});
    child.unref();
  } catch (e) { /* el probe siguiente decide */ }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getStatus() {
  const levels = await Promise.all(
    LEVELS.map(async (lv) => {
      let up = await probe(lv.port);
      if (!up) {
        up = await probe(lv.port);
      }
      return { ...lv, up };
    })
  );
  return levels;
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];

  if (req.method === 'GET' && url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  if (req.method === 'GET' && url === '/api/status') {
    try {
      const levels = await getStatus();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ levels }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  const u = new URL(req.url, 'http://localhost');
  if (await proxy.handle(req, res, u)) return;
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`JS Sandbox Bypass — hub en http://localhost:${PORT}`);
});
