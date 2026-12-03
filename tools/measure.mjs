// Prints the validation measurements quoted in docs/06-validation.md.
import { Voice } from '../web/engine/voice.js';
import { CentralPRNG } from '../web/engine/rng.js';
import { pitchToHz } from '../web/engine/tuning.js';
import { naiveStaircase } from '../web/engine/wavetable.js';
import { PLF } from '../web/engine/plf.js';
import { zeroCrossFreq, harmonicFraction } from '../test/helpers.mjs';

const sr = 48000;
const square = Array.from({ length: 32 }, (_, i) => (i < 11 ? 15 : i < 20 ? 6 : 0));
const sine = Array.from({ length: 32 }, (_, i) => Math.round(7.5 + 7.5 * Math.sin((2 * Math.PI * i) / 32)));

function voice(word, edo, mem, w = 9.5) {
  const v = new Voice(sr, new CentralPRNG(5), 0, null);
  v.toleranceOn = false; v.mode = 1; v.word = word; v.edo = edo;
  v.setMemory('A', mem); v.setMemory('B', mem.map((x) => 15 - x));
  v.timbre.frozen = true; v.timbre.value = w;
  v.loud.frozen = true; v.loud.value = 10;
  return v;
}

console.log('## Pitch accuracy (sine memory, zero-crossing estimate over 0.75 s)\n');
console.log('| word | steps/oct | expected Hz | measured Hz | error (cents) |\n|---|---|---|---|---|');
for (const [word, edo] of [[0, 12], [24, 12], [57, 12], [69, 12], [84, 12], [100, 12], [110, 12], [48, 16], [64, 16], [77, 20], [90, 18]]) {
  const v = voice(word, edo, sine, 5);
  const x = new Float32Array(sr);
  for (let i = 0; i < sr; i++) x[i] = v.process(0, 0, 0, 0, 0, false);
  const f = zeroCrossFreq(x.subarray(sr / 4), sr), e = pitchToHz(word, edo);
  console.log(`| ${word} | ${edo} | ${e.toFixed(3)} | ${f.toFixed(3)} | ${(1200 * Math.log2(f / e)).toFixed(3)} |`);
}

console.log('\n## Aliasing (alias + noise power relative to total, least-squares harmonic fit, 8192 samples)\n');
console.log('| waveshape | f (Hz) | band-limited voice (dB) | naive staircase (dB) |\n|---|---|---|---|');
for (const [name, mem] of [['3-level pulse', square], ['sine (4-bit)', sine]]) {
  for (const word of [48, 72, 87, 100, 108]) {
    const v = voice(word, 12, mem); v.ratio = 64;
    for (let i = 0; i < 4000; i++) v.process(0, 0, 0, 0, 0, false);
    const x = new Float64Array(8192);
    for (let i = 0; i < x.length; i++) x[i] = v.process(0, 0, 0, 0, 0, false);
    const f = v.freq;
    const y = new Float64Array(8192); let ph = 0;
    for (let i = 0; i < y.length; i++) { y[i] = naiveStaircase(mem, ph); ph = (ph + f / sr) % 1; }
    const db = (fr) => (10 * Math.log10(Math.max(1e-12, 1 - fr))).toFixed(1);
    console.log(`| ${name} | ${f.toFixed(1)} | ${db(harmonicFraction(x, sr, f))} | ${db(harmonicFraction(y, sr, f))} |`);
  }
}

console.log('\n## Envelope slew (piecewise-linear generator, 0 to 10 V and back)\n');
console.log('| rate code | attack V/s | attack 0-10 V (ms) | decay 10-0 V (ms) |\n|---|---|---|---|');
for (const code of [0, 5, 10, 15]) {
  const p = new PLF(sr, true);
  p.setWord(15, code); let n = 0; while (p.value < 10) { p.tick(); n++; }
  const a = (n / sr) * 1000;
  p.setWord(0, code); n = 0; while (p.value > 0) { p.tick(); n++; }
  console.log(`| ${code} | ${p.vps.toFixed(1)} | ${a.toFixed(2)} | ${((n / sr) * 1000).toFixed(2)} |`);
}
