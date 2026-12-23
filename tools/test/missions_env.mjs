/** Runs game code in Node: TypeScript through vite's module runner, files of public/ through fetch, and the few browser
 *  objects the modules touch. No port is opened. */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const real = globalThis.fetch;

globalThis.fetch = async (url, o) => {
  const u = String(url).split('?')[0];
  if (!u.startsWith('/')) return real(url, o);
  if (u === '/__wgsl.json') return new Response('{}');
  const f = [join(root, 'public', u), join(root, u)].find(existsSync);
  return f
    ? new Response(readFileSync(f), {
        headers: { 'content-type': u.endsWith('.json') ? 'application/json' : 'application/octet-stream' },
      })
    : new Response('', { status: 404 });
};

const store = new Map();

Object.assign(globalThis, {
  localStorage: {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, String(v)),
    removeItem: k => void store.delete(k),
    clear: () => store.clear(),
  },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  location: globalThis.location ?? { search: '' },
  addEventListener: globalThis.addEventListener ?? (() => {}),
  removeEventListener: globalThis.removeEventListener ?? (() => {}),
  window: globalThis,
  // constants that modules read while they load; nothing here ever talks to a GPU
  GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
  GPUBufferUsage: {
    MAP_READ: 1,
    MAP_WRITE: 2,
    COPY_SRC: 4,
    COPY_DST: 8,
    INDEX: 16,
    VERTEX: 32,
    UNIFORM: 64,
    STORAGE: 128,
    INDIRECT: 256,
    QUERY_RESOLVE: 512,
  },
  GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
  GPUMapMode: { READ: 1, WRITE: 2 },
});

export async function open() {
  const vite = await createServer({
    configFile: false,
    root,
    logLevel: 'error',
    appType: 'custom',
    cacheDir: join(root, '.cache/vite-test'),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  return { load: p => vite.ssrLoadModule(p), close: () => vite.close() };
}
