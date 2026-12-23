#!/usr/bin/env node
/** Tests what the player gets: builds the game into its own folder, serves it the way npm start does and lets the bot
 *  drive it.
 *  node tools/test/built.mjs [any arguments of tools/play.mjs]     without arguments: 30 s north on Bay Street
 *  Exit code of play.mjs; the server ends with the test. */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  out = '.cache/dist-test',
  args = process.argv.slice(2);

const run = (file, a, stdio = 'inherit') =>
  spawn(process.execPath, [path.join(root, file), ...a], { cwd: root, stdio });

const end = c => new Promise(ok => c.on('exit', n => ok(n ?? 1)));
if (await end(run('tools/start.mjs', ['--build', '--out', out]))) process.exit(1);
const server = run('tools/start.mjs', ['--no-open', '--port', '5230', '--out', out], ['ignore', 'pipe', 'inherit']);

const url = await new Promise((ok, no) => {
  let s = '';
  server.stdout.on('data', d => {
    s += d;
    const m = /runs at (\S+)\//.exec(s);
    if (m) ok(m[1]);
  });
  server.on('exit', () => no(new Error('the server ended: ' + s)));
});

console.log('serving the build at ' + url);

const code = await end(
  run('tools/play.mjs', [
    ...(args.length
      ? args
      : ['at=-12,415,0', 'bot=-12,60;-10,-560', '--seconds', '30', '--every', '6', '--out', '.cache/shots/built']),
    '--origin',
    url,
  ]),
);

server.kill();
process.exit(code);
