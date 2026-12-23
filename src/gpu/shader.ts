/** WGSL preprocessor and module cache.
 *  #include <common/brdf>      -> /src/shaders/common/brdf.wgsl   (each file once per module)
 *  #include </src/gi/x.wgsl>   -> absolute from project root
 *  #use frame, samplers, ...   -> declares named global bindings (group 0, see globals.ts) and records them for the pipeline layout
 *  #define NAME value | #undef NAME | #if EXPR | #ifdef X | #ifndef X | #elif EXPR | #else | #endif   (EXPR: names, numbers, ! && || == != < > ( ) defined(X))
 */
const FILES: Record<string, string> = import.meta.env.DEV
  ? await (await fetch('/__wgsl.json')).json()
  : (await import('./shader-files')).files;

const VIRTUAL = new Map<string, string>();
/** Register generated code as an include, e.g. registerInclude('gen/frame', text). */
export const registerInclude = (name: string, code: string) => VIRTUAL.set(name, code);

export type Defines = Record<string, string | number | boolean>;

export interface Preprocessed {
  code: string;
  uses: Set<string>;
  map: { file: string; line: number }[];
}

let declareGlobal: (name: string) => string = n => {
  throw new Error('globals not initialised: ' + n);
};

export const setGlobalDeclarer = (f: (name: string) => string) => {
  declareGlobal = f;
};

function load(path: string): [string, string] {
  if (VIRTUAL.has(path)) return [path, VIRTUAL.get(path)!];
  const p = path.startsWith('/') ? path : `/src/shaders/${path}${path.endsWith('.wgsl') ? '' : '.wgsl'}`;
  const c = FILES[p] ?? FILES[p + '.wgsl'];
  if (c === undefined) throw new Error(`WGSL include not found: ${path}`);
  return [p, c];
}

export function preprocess(entry: string | { name: string; code: string }, defines: Defines = {}): Preprocessed {
  const defs = new Map<string, string>(
    Object.entries(defines).map(([k, v]) => [k, v === true ? '1' : v === false ? '0' : String(v)]),
  );
  const out: string[] = [],
    map: Preprocessed['map'] = [],
    once = new Set<string>(),
    uses = new Set<string>();
  const evalExpr = (e: string): boolean => {
    let s = e.replace(/defined\s*\(\s*(\w+)\s*\)/g, (_, n) => (defs.has(n) ? '1' : '0'));
    for (let i = 0; i < 8; i++) {
      const t = s.replace(/\b[A-Za-z_]\w*\b/g, n => defs.get(n) ?? '0');
      if (t === s) break;
      s = t;
    }
    if (!/^[\d\s.!&|=<>()+\-*]*$/.test(s)) throw new Error('bad #if expression: ' + e);
    return !!Function(`return (${s || 0})`)();
  };
  const run = (name: string, code: string) => {
    const st: { on: boolean; taken: boolean }[] = [];
    const active = () => st.every(s => s.on);
    const lines = code.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i],
        m = /^\s*#(\w+)\s*(.*?)\s*(\/\/.*)?$/.exec(L);
      if (m) {
        const [, d, a] = m;
        if (d === 'if' || d === 'ifdef' || d === 'ifndef') {
          const v = active() && (d === 'if' ? evalExpr(a) : d === 'ifdef' ? defs.has(a) : !defs.has(a));
          st.push({ on: v, taken: v });
          continue;
        }
        if (d === 'elif') {
          const s = st[st.length - 1];
          s.on = false;
          if (!s.taken && active2(st) && evalExpr(a)) {
            s.on = true;
            s.taken = true;
          }
          continue;
        }
        if (d === 'else') {
          const s = st[st.length - 1];
          s.on = !s.taken;
          s.taken = true;
          continue;
        }
        if (d === 'endif') {
          st.pop();
          continue;
        }
        if (!active()) continue;
        if (d === 'include') {
          const p = a.replace(/^[<"]|[>"]$/g, '');
          const [f, c] = load(p);
          if (!once.has(f)) {
            once.add(f);
            run(f, c);
          }
          continue;
        }
        if (d === 'use') {
          for (const n of a.split(/[\s,]+/).filter(Boolean))
            if (!uses.has(n)) {
              uses.add(n);
              for (const g of declareGlobal(n).split('\n')) {
                out.push(g);
                map.push({ file: `global:${n}`, line: 1 });
              }
            }
          continue;
        }
        if (d === 'define') {
          const k = /^(\w+)\s*(.*)$/.exec(a)!;
          if (!defs.has(k[1])) defs.set(k[1], k[2] || '1');
          continue;
        }
        if (d === 'undef') {
          defs.delete(a);
          continue;
        }
        throw new Error(`${name}:${i + 1}: unknown directive #${d}`);
      }
      if (!active()) continue;
      let s = L;
      if (defs.size)
        for (let k = 0; k < 4; k++) {
          const t = s.replace(/\b[A-Z][A-Z0-9_]+\b/g, n => {
            const v = defs.get(n);
            return v !== undefined ? v : n;
          });
          if (t === s) break;
          s = t;
        }
      out.push(s);
      map.push({ file: name, line: i + 1 });
    }
    if (st.length) throw new Error(`${name}: unterminated #if`);
  };
  const active2 = (st: { on: boolean }[]) => st.slice(0, -1).every(s => s.on);
  if (typeof entry === 'string') {
    const [f, c] = load(entry);
    once.add(f);
    run(f, c);
  } else run(entry.name, entry.code);
  // `enable` / `requires` directives must come first
  const en: string[] = [],
    enm: Preprocessed['map'] = [];
  for (let i = 0; i < out.length; i++)
    if (/^\s*(enable|requires|diagnostic)\b/.test(out[i])) {
      if (!en.includes(out[i].trim())) {
        en.push(out[i].trim());
        enm.push(map[i]);
      }
      out[i] = '';
    }
  return { code: [...en, ...out].join('\n'), uses, map: [...enm, ...map] };
}

export interface Shader {
  module: GPUShaderModule;
  uses: Set<string>;
  code: string;
  name: string;
}

const cache = new WeakMap<GPUDevice, Map<string, Shader>>();

export function shader(
  device: GPUDevice,
  entry: string | { name: string; code: string },
  defines: Defines = {},
): Shader {
  const pp = preprocess(entry, defines),
    name = typeof entry === 'string' ? entry : entry.name;
  let c = cache.get(device);
  if (!c) cache.set(device, (c = new Map()));
  const hit = c.get(pp.code);
  if (hit) return hit;
  const module = device.createShaderModule({ label: name, code: pp.code });
  module.getCompilationInfo().then(info => {
    for (const m of info.messages) {
      if (m.type !== 'error') continue;
      const at = pp.map[m.lineNum - 1];
      const src = pp.code
        .split('\n')
        .slice(Math.max(0, m.lineNum - 3), m.lineNum + 1)
        .join('\n');
      console.error(`[wgsl] ${name} -> ${at?.file}:${at?.line}:${m.linePos} ${m.message}\n${src}`);
    }
  });
  const s: Shader = { module, uses: pp.uses, code: pp.code, name };
  c.set(pp.code, s);
  return s;
}
