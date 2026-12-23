#!/usr/bin/env node
/** Runs a command while holding one of two slots of its kind, so that large jobs do not overload the computer. Slots
 *  are given out in the order of asking (tools/queue.mjs).
 *  node tools/slot.mjs heavy -- <cmd> [args]     city compiler stages, anything over ~1.5 GB or over a minute of full CPU  (2 slots)
 *  node tools/slot.mjs blender -- <cmd> [args]   Blender runs under ~1.5 GB (2 slots)
 *  node tools/slot.mjs gpu -- <cmd> [args]       other headless-GPU work; tools/shot.mjs already takes a gpu slot by itself (2 slots)
 */
import { spawn } from 'node:child_process';
import { takeSlot } from './queue.mjs';

const N = { heavy: 2, blender: 2, gpu: 2 },
  a = process.argv.slice(2),
  pool = a[0],
  i0 = a.indexOf('--'),
  cmd = a.slice(i0 + 1);

if (!N[pool] || i0 < 0 || !cmd.length) {
  console.error('usage: slot.mjs heavy|blender|gpu -- cmd args');
  process.exit(2);
}

let child = null;

const ends = s => {
  if (child) child.kill(s);
  else process.exit(130);
};

for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => ends(s));
const { release, waited } = await takeSlot(pool, N[pool], 0);
if (waited > 3000) console.error(`[slot] waited ${(waited / 1000).toFixed(0)}s for ${pool}`);
// Blender runs at utility priority with four threads unless told otherwise.
if (/blender$/i.test(cmd[0]) && !cmd.includes('-t') && !cmd.includes('--threads')) cmd.splice(1, 0, '-t', '4');
if (pool === 'blender' && process.platform === 'darwin') cmd.unshift('/usr/sbin/taskpolicy', '-c', 'utility');

child = spawn(cmd[0], cmd.slice(1), {
  stdio: 'inherit',
  env: { OMP_NUM_THREADS: '4', OPENBLAS_NUM_THREADS: '4', VECLIB_MAXIMUM_THREADS: '4', ...process.env },
});

child.on('exit', (code, sig) => {
  release();
  process.exit(code ?? (sig ? 1 : 0));
});

child.on('error', e => {
  console.error(e.message);
  release();
  process.exit(127);
});
