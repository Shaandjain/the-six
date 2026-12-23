/** 32-bit float WAV writer: no clipping, so the analyser sees true levels. */
import fs from 'node:fs';
import path from 'node:path';

export function writeWav(file, chans, sr = 48000) {
  const n = chans[0].length,
    c = chans.length,
    b = Buffer.alloc(44 + n * c * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * c * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(3, 20);
  b.writeUInt16LE(c, 22);
  b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * c * 4, 28);
  b.writeUInt16LE(c * 4, 32);
  b.writeUInt16LE(32, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * c * 4, 40);
  const f = new Float32Array(b.buffer, b.byteOffset + 44, n * c);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) f[i * c + k] = chans[k][i];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, b);
}
