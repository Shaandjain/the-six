/** lab/physics.html: the numeric tests of tools/test/physics.mjs in a browser worker instead of Node. No canvas and no GPU, so it may run beside anything else.
 *  ?only=kerb                      tests whose name contains the word
 *  ?file=/path/to/x.mjs&args=a,b   any other script written against tools/test/vehicle/runs.mjs; what it logs appears on the page
 */
const root = location.origin,
  NODE: Record<string, string> = {
    'node:fs':
      "export default { readFileSync(url) { const x = new XMLHttpRequest(); x.open('GET', url, false); x.send(); return x.responseText } }",
    'node:test': 'export default (name, run) => self.tests.push([name, run])',
    'node:assert/strict': `const no = (m, a, b) => { throw new Error((m ?? 'assertion') + ': ' + JSON.stringify(a) + ' instead of ' + JSON.stringify(b)) }
    export default { ok: (x, m) => x || no(m, x, true), equal: (a, b, m) => Object.is(a, b) || no(m, a, b), deepEqual: (a, b, m) => JSON.stringify(a) === JSON.stringify(b) || no(m, a, b) }`,
  };

const files = new Map<string, Promise<string>>();

/** Address of a script whose imports lead to other scripts loaded this way. The changing query goes past the cache of
 *  the dev server, which does not watch tools/. */
const load = (path: string): Promise<string> => {
  if (!files.has(path))
    files.set(
      path,
      (async () => {
        let s: string = NODE[path] ?? (await import(/* @vite-ignore */ `${root}${path}?raw&n=${Date.now()}`)).default;
        // the lines before teach Node to read TypeScript
        if (path.endsWith('/headless.mjs')) s = s.slice(s.indexOf('Object.defineProperty(globalThis'));
        s = s.replaceAll('import.meta.url', JSON.stringify(root + path));
        for (const [all, spec] of [...s.matchAll(/ from '(node:[^']+|\.[^']+)'/g)])
          s = s.replace(
            all,
            ` from '${await load(spec.startsWith('.') ? new URL(spec, root + path).pathname : spec)}'`,
          );
        return URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
      })(),
    );
  return files.get(path)!;
};

if (typeof document === 'undefined')
  onmessage = async e => {
    const { file, only, args } = e.data as { file: string; only: string; args: string[] },
      tests: [string, (t: object) => Promise<void>][] = [],
      say = (s: string) => postMessage(s),
      us = () => performance.now() * 1000;
    Object.assign(globalThis, {
      tests,
      process: {
        argv: ['', file, ...args],
        exit() {},
        cpuUsage: (since?: { user: number }) => ({ user: us() - (since?.user ?? 0), system: 0 }),
      },
    });
    console.log = (...a) => say(a.join(' '));
    let good = 0,
      n = 0;
    const t0 = performance.now(),
      took = (t: number) => ((performance.now() - t) / 1000).toFixed(1) + ' s';
    try {
      await import(/* @vite-ignore */ await load(file));
    } catch (x) {
      say(`FAILED to run ${file}: ${(x as Error).stack ?? x}`);
    }
    for (const [name, run] of tests)
      if (name.includes(only)) {
        const t = performance.now(),
          notes: string[] = [];
        let bad = '';
        n++;
        try {
          await run({ diagnostic: (s: string) => notes.push(s) });
          good++;
        } catch (x) {
          bad = (x as Error).message;
        }
        say(
          `${bad ? 'FAILED' : 'ok    '} ${name}, ${took(t)}${bad ? `\n         ${bad}` : ''}${notes.map(s => `\n         ${s}`).join('')}`,
        );
      }
    say(tests.length ? `${good} of ${n} passed in ${took(t0)}` : `finished in ${took(t0)}`);
  };
else {
  const q = new URLSearchParams(location.search),
    out = document.body.appendChild(document.createElement('pre')),
    w = new Worker(import.meta.url, { type: 'module' });
  out.style.cssText = 'margin:20px;font:13px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap';
  w.onmessage = e => {
    out.textContent += e.data + '\n';
    if (/ (passed|finished) in /.test(' ' + e.data)) document.title = e.data;
  };
  w.onerror = e => {
    out.textContent += `FAILED: ${e.message}\n`;
  };
  w.postMessage({
    file: q.get('file') ?? '/tools/test/physics.mjs',
    only: q.get('only') ?? '',
    args: q.get('args')?.split(',') ?? [],
  });
}

export {};
