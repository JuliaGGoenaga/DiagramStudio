#!/usr/bin/env node
// Local "agent" mode for Diagram Studio. No dependencies: `node server.mjs` (PORT env, default 5178).
// Serves the app, reads/writes diagrams/*.json, keeps backups in diagrams/.history/ and pushes
// live-reload events when a file changes on disk (e.g. edited by Claude Code, Copilot or Codex).
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIAG = path.join(ROOT, 'diagrams');
const HIST = path.join(DIAG, '.history');
const PORT = Number(process.env.PORT || 5178);
const HOST = '127.0.0.1';
fs.mkdirSync(HIST, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json' };
// Figures may live in sub-folders of diagrams/ ("folder/sub/name.json"). No dot-segments (.history, .trash…).
const okSeg = s => /^[\p{L}\p{N}_\-. ()&+,]+$/u.test(s) && !s.startsWith('.') && s.length <= 120;
const okFolder = n => typeof n === 'string' && n.split('/').every(okSeg);
const okName = n => typeof n === 'string' && /\.json$/.test(n) && okFolder(n);
const TRASH = path.join(DIAG, '.trash');
async function walk(dir = DIAG, pre = '') {
  const out = { files: [], folders: [] };
  let entries = [];
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; } // moved meanwhile
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const rel = pre + e.name;
    if (e.isDirectory()) {
      out.folders.push(rel);
      const sub = await walk(path.join(dir, e.name), rel + '/');
      out.files.push(...sub.files); out.folders.push(...sub.folders);
    } else if (okName(rel)) {
      try { out.files.push({ name: rel, mtime: fs.statSync(path.join(dir, e.name)).mtimeMs }); } catch { /* moved meanwhile */ }
    }
  }
  return out;
}

const clients = new Set();
const lastWritten = new Map(); // name -> content we wrote ourselves (avoid echoing the app's own saves)
function broadcast(event, data) {
  for (const res of clients) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

let debounce = new Map();
fs.watch(DIAG, { recursive: true }, (evt, name) => {
  if (name) name = name.split(path.sep).join('/');
  if (name && !name.startsWith('.') && !name.includes('/.') && !name.endsWith('.json')) { broadcast('list', {}); return; }
  if (!name || !okName(name)) return;
  clearTimeout(debounce.get(name));
  debounce.set(name, setTimeout(async () => {
    try {
      const txt = await fsp.readFile(path.join(DIAG, name), 'utf8');
      if (lastWritten.get(name) === txt) return;
      JSON.parse(txt); // only announce complete, valid JSON
      lastWritten.set(name, txt);
      console.log(`↻ ${name} cambiado en disco`);
      broadcast('changed', { name });
    } catch (e) {
      if (e.code === 'ENOENT') broadcast('list', {});
    }
  }, 150));
});

async function backup(name) {
  const src = path.join(DIAG, name);
  if (!fs.existsSync(src)) return;
  const dir = path.join(HIST, name.replace(/\.json$/, ''));
  await fsp.mkdir(dir, { recursive: true });
  const files = (await fsp.readdir(dir)).sort();
  const last = files[files.length - 1];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  // at most one backup per minute per file, keep 60
  if (last && Date.now() - fs.statSync(path.join(dir, last)).mtimeMs < 60_000) return;
  await fsp.copyFile(src, path.join(dir, stamp + '.json'));
  for (const f of files.slice(0, Math.max(0, files.length - 59))) await fsp.rm(path.join(dir, f));
}

const body = req => new Promise((res, rej) => {
  let s = ''; req.on('data', c => { s += c; if (s.length > 50e6) rej(new Error('too large')); }); req.on('end', () => res(s)); req.on('error', rej);
});
const send = (res, code, data, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const p = decodeURIComponent(url.pathname);

    if (p === '/api/ping') return send(res, 200, { ok: true, mode: 'local', root: ROOT });

    if (p === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
      req.on('close', () => { clients.delete(res); clearInterval(ping); });
      return;
    }

    if (p === '/api/diagrams' && req.method === 'GET') {
      const { files } = await walk();
      return send(res, 200, files.sort((a, b) => b.mtime - a.mtime));
    }
    if (p === '/api/tree' && req.method === 'GET') {
      const t = await walk();
      t.files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      t.folders.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      return send(res, 200, t);
    }
    if (p === '/api/folders' && req.method === 'POST') {
      const { name } = JSON.parse(await body(req));
      if (!okFolder(name)) return send(res, 400, { error: 'nombre de carpeta no válido' });
      await fsp.mkdir(path.join(DIAG, name), { recursive: true });
      broadcast('list', {});
      return send(res, 200, { ok: true });
    }
    // move / rename a figure or a folder: { from, to }
    if (p === '/api/move' && req.method === 'POST') {
      const { from, to } = JSON.parse(await body(req));
      const isFile = /\.json$/.test(from);
      if (!(isFile ? okName(from) && okName(to) : okFolder(from) && okFolder(to))) return send(res, 400, { error: 'nombre no válido' });
      if (!isFile && (to + '/').startsWith(from + '/')) return send(res, 400, { error: 'no se puede mover una carpeta dentro de sí misma' });
      const a = path.join(DIAG, from), b = path.join(DIAG, to);
      if (!fs.existsSync(a)) return send(res, 404, { error: 'no existe' });
      if (fs.existsSync(b)) return send(res, 409, { error: 'ya existe ' + to });
      await fsp.mkdir(path.dirname(b), { recursive: true });
      await fsp.rename(a, b);
      broadcast('list', {});
      return send(res, 200, { ok: true });
    }
    // delete: figures go to diagrams/.trash/, folders only when empty
    if (p === '/api/delete' && req.method === 'POST') {
      const { name } = JSON.parse(await body(req));
      if (/\.json$/.test(name)) {
        if (!okName(name)) return send(res, 400, { error: 'nombre no válido' });
        await fsp.mkdir(TRASH, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        await fsp.rename(path.join(DIAG, name), path.join(TRASH, stamp + '__' + name.replace(/\//g, '__')));
      } else {
        if (!okFolder(name)) return send(res, 400, { error: 'nombre no válido' });
        const dir = path.join(DIAG, name);
        if ((await fsp.readdir(dir)).some(f => !f.startsWith('.'))) return send(res, 409, { error: 'la carpeta no está vacía' });
        await fsp.rm(dir, { recursive: true });
      }
      broadcast('list', {});
      return send(res, 200, { ok: true });
    }

    const m = p.match(/^\/api\/diagrams\/(.+)$/);
    if (m) {
      const name = m[1];
      if (!okName(name)) return send(res, 400, { error: 'nombre no válido' });
      const file = path.join(DIAG, name);
      if (req.method === 'GET') {
        if (!fs.existsSync(file)) return send(res, 404, { error: 'no existe' });
        return send(res, 200, await fsp.readFile(file, 'utf8'));
      }
      if (req.method === 'PUT') {
        const txt = await body(req);
        JSON.parse(txt);
        await backup(name);
        lastWritten.set(name, txt);
        await fsp.mkdir(path.dirname(file), { recursive: true });
        await fsp.writeFile(file, txt);
        broadcast('list', {});
        return send(res, 200, { ok: true });
      }
    }

    // images written by the Gist sync: { data: "data:image/png;base64,…" } → assets/<path>
    const ma = p.match(/^\/api\/assets\/(.+)$/);
    if (ma && req.method === 'PUT') {
      const rel = ma[1];
      if (!rel.startsWith('assets/') || !rel.split('/').every(okSeg) || !/\.(png|jpe?g|webp|gif|svg)$/i.test(rel)) return send(res, 400, { error: 'ruta de imagen no válida' });
      const { data } = JSON.parse(await body(req));
      const m64 = String(data || '').match(/^data:[^;,]+;base64,(.*)$/s);
      if (!m64) return send(res, 400, { error: 'imagen no válida' });
      const file = path.join(ROOT, rel);
      await fsp.mkdir(path.dirname(file), { recursive: true });
      await fsp.writeFile(file, Buffer.from(m64[1], 'base64'));
      return send(res, 200, { ok: true });
    }

    if (p === '/api/selection' && req.method === 'POST') {
      const txt = await body(req);
      JSON.parse(txt);
      await fsp.writeFile(path.join(DIAG, '.selection.json'), JSON.stringify(JSON.parse(txt), null, 2));
      return send(res, 200, { ok: true });
    }

    // static files
    let rel = p === '/' ? '/index.html' : p;
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT + path.sep) || rel.split('/').some(s => s.startsWith('.') && s.length > 1)) return send(res, 403, 'forbidden', 'text/plain');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'not found', 'text/plain');
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    send(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Diagram Studio (modo local · agente) → http://localhost:${PORT}`);
  console.log(`Diagramas en: ${DIAG}`);
});
