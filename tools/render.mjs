// Offline render of every demo patch to 16-bit stereo WAV (renders/<id>.wav).
// Usage: node tools/render.mjs [seconds] [presetId...]
import { writeFile, mkdir } from 'node:fs/promises';
import { Machine } from '../web/engine/machine.js';
import { PRESETS } from '../web/engine/presets.js';

const sr = 48000;
const secs = Number(process.argv[2] || 30);
const ids = process.argv.slice(3);
await mkdir('renders', { recursive: true });

function wav(L, R) {
  const n = L.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  return buf;
}

for (const p of PRESETS) {
  if (ids.length && !ids.includes(p.id)) continue;
  const m = new Machine(sr, 1969);
  p.build(m);
  const n = secs * sr, L = new Float32Array(n), R = new Float32Array(n);
  const B = 128, bl = new Float32Array(B), br = new Float32Array(B);
  for (let i = 0; i < n; i += B) { m.process(bl, br, B); L.set(bl.subarray(0, Math.min(B, n - i)), i); R.set(br.subarray(0, Math.min(B, n - i)), i); }
  await writeFile(`renders/${p.id}.wav`, wav(L, R));
  console.log(`renders/${p.id}.wav  ${secs} s`);
}
