/** Bundles tools/kit/<name>.ts (the game's sources use imports that only a bundler resolves) and runs it in node,
 *  without a browser or GPU.
 *     node tools/kit/run.mjs check [all | ix_iz ...]     errors, counts and time of the placement rules on real tiles
 *     node tools/kit/run.mjs view <place | x,y,z,tx,ty,tz> out.png [options]   quick software picture of the same */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const name = process.argv.splice(2, 1)[0],
  out = path.resolve(import.meta.dirname, `../../.cache/kit/${name}.mjs`),
  b = await rolldown({
    input: path.join(import.meta.dirname, name + '.ts'),
    platform: 'node',
    logLevel: 'silent',
    plugins: [
      {
        name: 'no-shaders',
        load: id =>
          id.endsWith('/gpu/shader.ts') ? 'export const registerInclude = () => {}, shader = () => ({})' : null,
      },
    ],
  });

await b.write({ file: out, format: 'esm' });
await import(pathToFileURL(out).href);
