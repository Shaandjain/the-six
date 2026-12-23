#!/usr/bin/env node
/** npm start: builds the game when its sources changed, serves it on this computer only and opens it in a browser that has WebGPU.
 *  node tools/start.mjs [--port 5200] [--no-open] [--build] [--as-is] [--out dist]     --build builds again and stops there, --as-is serves the last build even when sources are newer
 *  The city, textures and models stay in public/ and are served from there: copying them into the build would double
 *  600 MB. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  a = process.argv.slice(2),
  opt = k => {
    const i = a.indexOf('--' + k);
    return i < 0 ? undefined : a[i + 1] === undefined || a[i + 1].startsWith('--') ? '1' : a[i + 1];
  };

const dist = path.resolve(root, opt('out') ?? 'dist'),
  pub = path.join(root, 'public'),
  page = path.join(dist, 'index.html');

const age = f => {
  try {
    return fs.statSync(f).mtimeMs;
  } catch {
    return 0;
  }
};

const newest = d => {
  let t = 0;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'lab') t = Math.max(t, newest(p));
    } else if (/\.(ts|wgsl|json|css)$/.test(e.name)) t = Math.max(t, age(p));
  }
  return t;
};

async function build() {
  console.log('Building the game ...');
  const t = Date.now(),
    { build } = await import('vite');
  await build({ root, logLevel: 'warn', build: { outDir: dist, emptyOutDir: true, copyPublicDir: false } });
  console.log(`Built in ${((Date.now() - t) / 1000).toFixed(1)} s.`);
}

if (
  opt('build') ||
  !fs.existsSync(page) ||
  (!opt('as-is') &&
    age(page) <
      Math.max(newest(path.join(root, 'src')), newest(path.join(root, 'data')), age(path.join(root, 'index.html'))))
)
  await build();

if (opt('build')) process.exit(0);

if (!fs.existsSync(path.join(pub, 'city/index.json'))) {
  console.error(
    'public/city is missing. It is part of the repository; docs/modules/world-data.md tells how it is made.',
  );
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const find = url => {
  let u;
  try {
    u = decodeURIComponent(url.split('?')[0]);
  } catch {
    return null;
  }
  if (u.endsWith('/')) u += 'index.html';
  for (const base of [dist, pub]) {
    const p = path.join(base, path.normalize(u));
    if (!p.startsWith(base + path.sep)) continue;
    try {
      const st = fs.statSync(p);
      if (st.isFile()) return { p, st };
    } catch {}
  }
  return null;
};

const server = http.createServer((q, r) => {
  if (q.method !== 'GET' && q.method !== 'HEAD') {
    r.writeHead(405).end();
    return;
  }
  const f = find(q.url ?? '/');
  if (!f) {
    r.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    return;
  }
  // files under assets/ carry a hash in their name and never change, everything else is asked for again and answered
  // with 304
  const tag = `"${f.st.mtimeMs.toString(36)}-${f.st.size.toString(36)}"`,
    head = {
      'content-type': TYPES[path.extname(f.p)] ?? 'application/octet-stream',
      etag: tag,
      'cache-control': f.p.startsWith(path.join(dist, 'assets') + path.sep)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    };
  if (q.headers['if-none-match'] === tag) {
    r.writeHead(304, head).end();
    return;
  }
  r.writeHead(200, { ...head, 'content-length': f.st.size });
  if (q.method === 'HEAD') {
    r.end();
    return;
  }
  const s = fs.createReadStream(f.p);
  s.on('error', () => r.destroy());
  r.on('close', () => s.destroy());
  s.pipe(r);
});

const run = (cmd, args) =>
  new Promise(ok => {
    const c = spawn(cmd, args, { stdio: 'ignore' });
    c.on('error', () => ok(false));
    c.on('exit', n => ok(n === 0));
  });

async function open(url) {
  if (process.platform === 'darwin') {
    for (const app of ['Google Chrome', 'Microsoft Edge']) if (await run('open', ['-a', app, url])) return true;
    return run('open', [url]);
  }
  return process.platform === 'win32' ? run('cmd', ['/c', 'start', '', url]) : run('xdg-open', [url]);
}

let port = Number(opt('port') ?? 5200),
  left = 12;

server.on('error', e => {
  if (e.code === 'EADDRINUSE' && left-- > 0) server.listen(++port, '127.0.0.1');
  else {
    console.error(e.message);
    process.exit(1);
  }
});

server.on('listening', async () => {
  const url = `http://localhost:${port}/`;
  console.log(`The Six runs at ${url}   (Ctrl-C stops it)`);
  if (!opt('no-open') && !(await open(url))) console.log('Open that address in Chrome, Edge or Safari 26.');
});

server.listen(port, '127.0.0.1');
