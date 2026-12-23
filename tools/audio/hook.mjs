/** Lets Node run the TypeScript sources of the game directly: adds the .ts that our bundler-style imports leave out and
 *  strips the types with the compiler Vite ships. */
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'rolldown/utils';

registerHooks({
  resolve(s, c, next) {
    return next(/^\.{1,2}\//.test(s) && !/\.(ts|mjs|js|json)$/.test(s) ? s + '.ts' : s, c);
  },
  load(url, c, next) {
    if (!url.endsWith('.ts')) return next(url, c);
    const f = fileURLToPath(url),
      r = transformSync(f, fs.readFileSync(f, 'utf8'), { lang: 'ts' });
    if (r.errors?.length) throw new Error(f + ': ' + JSON.stringify(r.errors[0]).slice(0, 400));
    return { format: 'module', source: r.code, shortCircuit: true };
  },
});
