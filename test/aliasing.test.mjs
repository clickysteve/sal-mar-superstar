import test from 'node:test';
import assert from 'node:assert/strict';
import { Voice } from '../web/engine/voice.js';
import { CentralPRNG } from '../web/engine/rng.js';
import { naiveStaircase } from '../web/engine/wavetable.js';
import { harmonicFraction } from './helpers.mjs';

const square = Array.from({ length: 32 }, (_, i) => (i < 11 ? 15 : i < 20 ? 6 : 0));

test('band-limited voice: alias power below -60 dB at 3 kHz', () => {
  const sr = 48000, N = 8192;
  const v = new Voice(sr, new CentralPRNG(5), 0, null);
  v.toleranceOn = false; v.mode = 1; v.word = 87; // 20 * 2^(87/12) = 3.04 kHz
  v.setMemory('A', square); v.setMemory('B', square);
  v.timbre.frozen = true; v.timbre.value = 9.5; // A only
  v.loud.frozen = true; v.loud.value = 10;
  v.ratio = 64; // smoother corner far above the band: measure the oscillator itself
  for (let i = 0; i < 4000; i++) v.process(0, 0, 0, 0, 0, false);
  const x = new Float64Array(N);
  for (let i = 0; i < N; i++) x[i] = v.process(0, 0, 0, 0, 0, false);
  const frac = harmonicFraction(x, sr, v.freq);
  const aliasDb = 10 * Math.log10(Math.max(1e-12, 1 - frac));
  assert.ok(aliasDb < -60, `alias ${aliasDb.toFixed(1)} dB`);
});

test('a naive (non-band-limited) staircase at the same pitch aliases badly (reference)', () => {
  const sr = 48000, N = 8192, f = 20 * 2 ** (87 / 12);
  const x = new Float64Array(N);
  let ph = 0;
  for (let i = 0; i < N; i++) { x[i] = naiveStaircase(square, ph); ph = (ph + f / sr) % 1; }
  const frac = harmonicFraction(x, sr, f);
  const aliasDb = 10 * Math.log10(1 - frac);
  assert.ok(aliasDb > -30, `naive alias ${aliasDb.toFixed(1)} dB`);
});
