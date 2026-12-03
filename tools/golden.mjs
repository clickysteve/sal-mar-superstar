// Reference audio for regression checks: renders every demo patch for a few seconds through
// the engine in 128-sample blocks (as the AudioWorklet does) and records a SHA-256 of the
// float samples plus RMS levels. `node tools/golden.mjs --write` records test/golden/audio.json;
// test/golden.test.mjs compares a fresh render with it, so any change to the DSP shows up.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { Machine } from '../web/engine/machine.js';
import { PRESETS } from '../web/engine/presets.js';

export const GOLDEN_SR = 48000;
export const GOLDEN_SECONDS = 4;
export const GOLDEN_FILE = new URL('../test/golden/audio.json', import.meta.url);

export function renderPreset(p, secs = GOLDEN_SECONDS, sr = GOLDEN_SR) {
  const m = new Machine(sr, 1969);
  p.build(m);
  const n = Math.round(secs * sr), L = new Float32Array(n), R = new Float32Array(n);
  const B = 128, bl = new Float32Array(B), br = new Float32Array(B);
  for (let i = 0; i < n; i += B) {
    m.process(bl, br, B);
    const k = Math.min(B, n - i);
    L.set(bl.subarray(0, k), i); R.set(br.subarray(0, k), i);
  }
  return { L, R };
}

export function fingerprint({ L, R }) {
  const h = createHash('sha256');
  h.update(new Uint8Array(L.buffer, L.byteOffset, L.byteLength));
  h.update(new Uint8Array(R.buffer, R.byteOffset, R.byteLength));
  let sl = 0, sr = 0;
  for (let i = 0; i < L.length; i++) { sl += L[i] * L[i]; sr += R[i] * R[i]; }
  return { sha256: h.digest('hex'), rmsL: Math.sqrt(sl / L.length), rmsR: Math.sqrt(sr / R.length) };
}

export async function readGolden() { return JSON.parse(await readFile(GOLDEN_FILE, 'utf8')); }

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const out = { sampleRate: GOLDEN_SR, seconds: GOLDEN_SECONDS, presets: {} };
  for (const p of PRESETS) out.presets[p.id] = fingerprint(renderPreset(p));
  if (process.argv.includes('--write')) { await writeFile(GOLDEN_FILE, JSON.stringify(out, null, 2) + '\n'); console.log('wrote test/golden/audio.json'); }
  else console.log(JSON.stringify(out, null, 2));
}
