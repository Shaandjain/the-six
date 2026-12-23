/** Runs the TypeScript sources in Node: strips types on the fly, reads JSON imports, serves public/ through fetch, and
 *  stands in for the few browser objects the modules touch. */
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'rolldown/utils';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** the missions and what lives in the free city are found by file name; most traffic tests do without them */
const missions = process.argv.includes('mission-run');

const list = (f, args) => {
  const [pattern, o] = new Function(`return [${args}]`)();
  return `({${[pattern]
    .flat()
    .flatMap(p => fs.globSync(p, { cwd: path.dirname(f) }))
    .map(p => JSON.stringify(p[0] === '.' ? p : './' + p))
    .map(p => `${p}: () => import(${p})${o?.import ? `.then(m => m[${JSON.stringify(o.import)}])` : ''}`)
    .join(', ')}})`;
};

registerHooks({
  resolve(spec, ctx, next) {
    if (/^\.\.?\//.test(spec) && !/\.\w+$/.test(spec))
      for (const e of ['.ts', '/index.ts']) {
        const u = new URL(spec + e, ctx.parentURL);
        if (fs.existsSync(fileURLToPath(u))) return { url: u.href, shortCircuit: true };
      }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:')) return next(url, ctx);
    const f = fileURLToPath(url);
    if (f.endsWith('.json') && !f.includes('node_modules'))
      return { format: 'module', shortCircuit: true, source: 'export default ' + fs.readFileSync(f, 'utf8') };
    if (!f.endsWith('.ts')) return next(url, ctx);
    const o = transformSync(
      f,
      fs
        .readFileSync(f, 'utf8')
        .replace(/import\.meta\.glob(?:<[^>]*>)?\(([^)]*)\)/g, (_, a) =>
          missions && f.includes('/src/game/') ? list(f, a) : '({})',
        )
        .replaceAll('import.meta.env', '({ DEV: true })'),
      { sourcemap: true },
    );
    return {
      format: 'module',
      shortCircuit: true,
      source: `${o.code}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(typeof o.map === 'string' ? o.map : JSON.stringify(o.map)).toString('base64')}`,
    };
  },
});

const real = globalThis.fetch;

globalThis.fetch = async (url, o) => {
  const u = String(url).split('?')[0];
  if (!u.startsWith('/')) return real(url, o);
  if (u === '/__wgsl.json') return new Response('{}', { headers: { 'content-type': 'application/json' } });
  const f = path.join(root, 'public', u);
  return fs.existsSync(f)
    ? new Response(fs.readFileSync(f), {
        headers: { 'content-type': u.endsWith('.json') ? 'application/json' : 'application/octet-stream' },
      })
    : new Response('', { status: 404 });
};

const store = new Map(),
  put = (k, value) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });

put('localStorage', {
  getItem: k => store.get(k) ?? null,
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: k => void store.delete(k),
});

put('matchMedia', () => ({ matches: false, addEventListener() {} }));
put('location', { search: '' });

for (const k of ['GPUTextureUsage', 'GPUBufferUsage', 'GPUShaderStage', 'GPUMapMode', 'GPUColorWrite'])
  globalThis[k] ??= new Proxy({}, { get: () => 0 });

/** import a source file, path relative to src/ */
export const src = p => import(new URL('../../../src/' + p, import.meta.url));
