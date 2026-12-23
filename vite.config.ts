import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const pub = fileURLToPath(new URL('./public/', import.meta.url));
const src = fileURLToPath(new URL('./src/', import.meta.url));

const wgsl = (dir: string, out: Record<string, string> = {}) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) wgsl(p, out);
    else if (e.name.endsWith('.wgsl'))
      out['/src/' + p.slice(src.length).replaceAll('\\', '/')] = readFileSync(p, 'utf8');
  }
  return out;
};

const TYPES: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

/** Vite lists public/ and import.meta.glob matches once. Assets and shaders are added while the server runs, so serve
 *  both straight from disk. */
const freshPublic: Plugin = {
  name: 'fresh-public',
  configureServer(s) {
    s.middlewares.use('/__wgsl.json', (_q, res) => {
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(wgsl(src)));
    });
    // The boot file and the lab pages look modules up with import.meta.glob: transform them anew on every load, so that
    // modules created meanwhile are found.
    s.middlewares.use((req, _res, next) => {
      const u = (req.url ?? '').split('?')[0],
        g = s.environments.client.moduleGraph;
      if (/^\/src\/(main|lab\/[\w-]+)\.ts$/.test(u))
        for (const m of g.getModulesByFile(join(src, u.slice(5))) ?? []) g.invalidateModule(m);
      next();
    });
    s.middlewares.use((req, res, next) => {
      const p = join(pub, normalize(decodeURIComponent((req.url ?? '/').split('?')[0])));
      if (!p.startsWith(pub)) return next();
      try {
        const st = statSync(p);
        if (!st.isFile()) return next();
        res.setHeader('content-type', TYPES[extname(p)] ?? 'application/octet-stream');
        res.setHeader('content-length', st.size);
        res.setHeader('cache-control', 'no-cache');
        createReadStream(p).pipe(res);
      } catch {
        next();
      }
    });
  },
};

// HMR is off on purpose: several tools screenshot pages while files are being edited,
// and a hot reload mid-capture would ruin the frame. Reload the page by hand.
export default defineConfig({
  appType: 'mpa', // a missing file is a 404 and not index.html
  plugins: [freshPublic],
  server: {
    port: 5199,
    strictPort: true,
    hmr: false,
    watch: { ignored: ['**/.cache/**', '**/docs/**', '**/public/**', '**/tools/**'] },
  },
  preview: { port: 5198 },
  worker: { format: 'es' },
  build: { target: 'esnext', assetsInlineLimit: 0, chunkSizeWarningLimit: 5000, license: true },
  optimizeDeps: { include: ['@dimforge/rapier3d-simd-compat'] },
});
