/** Jobs that would overload one computer together take turns: GPU pictures, large compiler stages, Blender.
 *  const { name, release, waited } = await takeSlot('gpu', 2, 60)      waits up to 60 minutes, 0 = for ever
 *  First come, first served. In .cache/locks: one file per slot with the process id of its holder, one ticket per
 *  waiting job. Tickets and slots of processes that no longer run are thrown away. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const dir = path.join(ROOT, '.cache/locks');
const sleep = ms => new Promise(done => setTimeout(done, ms));

function drop(file) {
  try {
    fs.unlinkSync(file);
  } catch {}
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

export async function takeSlot(pool, slots = 2, minutes = 60) {
  fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  const head = `ticket-${pool}-`;
  const mine = `${head}${t0}-${process.pid}`;
  const ticket = path.join(dir, mine);
  let held = null;
  fs.writeFileSync(ticket, '');

  const release = () => {
    drop(ticket);
    try {
      if (held && fs.readFileSync(held, 'utf8') === String(process.pid)) fs.unlinkSync(held);
    } catch {}
    held = null;
  };
  process.on('exit', release);

  /** waiting jobs, the oldest first */
  const line = () => {
    const tickets = fs.readdirSync(dir).filter(f => f.startsWith(head));
    const gone = tickets.filter(f => !alive(Number(f.split('-').at(-1))));
    for (const f of gone) drop(path.join(dir, f));
    return tickets.filter(f => !gone.includes(f)).sort();
  };
  const freeSlots = () => {
    const free = [];
    for (let i = 0; i < slots; i++) {
      const file = path.join(dir, pool + i);
      let pid = 0;
      try {
        pid = Number(fs.readFileSync(file, 'utf8'));
      } catch {
        free.push(file);
        continue;
      }
      if (pid && !alive(pid)) {
        drop(file);
        free.push(file);
      }
    }
    return free;
  };

  for (;;) {
    const free = freeSlots();
    const rank = line().indexOf(mine);
    if (rank >= 0 && rank < free.length) {
      try {
        fs.writeFileSync(free[rank], String(process.pid), { flag: 'wx' });
        held = free[rank];
        drop(ticket);
        return { name: path.basename(held), release, waited: Date.now() - t0 };
      } catch {} // somebody else was faster
    }
    if (minutes && Date.now() - t0 > minutes * 60000) {
      release();
      throw new Error(`waited ${minutes} min for a ${pool} slot`);
    }
    await sleep(150 + Math.min(Math.max(rank, 0), 6) * 60);
  }
}
