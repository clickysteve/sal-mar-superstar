import test from 'node:test';
import assert from 'node:assert/strict';
import { DAC_TABLE, buildTable, staircaseSpectrum, harmonicLimit, readTable, TABLE_SIZE, VOWEL_ROM } from '../web/engine/wavetable.js';

test('diode-resistor DAC (10k/20k/39k/82k) is monotonic but not exactly binary', () => {
  for (let i = 1; i < 16; i++) assert.ok(DAC_TABLE[i] > DAC_TABLE[i - 1]);
  assert.equal(DAC_TABLE[15], 1);
  const ideal = Array.from({ length: 16 }, (_, i) => i / 15);
  const maxErr = Math.max(...ideal.map((x, i) => Math.abs(x - DAC_TABLE[i])));
  assert.ok(maxErr > 0.001 && maxErr < 0.02, `DAC error ${maxErr}`); // about 0.3 % of full scale
});

test('band-limited table contains no harmonics above K', () => {
  const nib = Array.from({ length: 32 }, (_, i) => (i * 7) % 16);
  const out = new Float32Array(TABLE_SIZE);
  for (const K of [4, 12, 48]) {
    buildTable(nib, K, out);
    for (let k = K + 1; k < 120; k++) {
      let re = 0, im = 0;
      for (let n = 0; n < TABLE_SIZE; n++) { re += out[n] * Math.cos((2 * Math.PI * k * n) / TABLE_SIZE); im += out[n] * Math.sin((2 * Math.PI * k * n) / TABLE_SIZE); }
      assert.ok(Math.hypot(re, im) / TABLE_SIZE < 1e-5, `K=${K} harmonic ${k}`);
    }
  }
});

test('full-band table reproduces the staircase (32 steps) closely', () => {
  const nib = Array.from({ length: 32 }, (_, i) => (i < 16 ? 15 : 0));
  const out = new Float32Array(TABLE_SIZE);
  buildTable(nib, 48, out);
  // mid-step samples should approach +-0.5 (square wave, DC removed)
  const a = readTable(out, 0.25), b = readTable(out, 0.75);
  assert.ok(Math.abs(a - 0.5) < 0.08 && Math.abs(b + 0.5) < 0.08, `${a} ${b}`);
});

test('harmonic budget keeps the highest partial below 0.45 fs', () => {
  for (const f of [20, 100, 440, 1000, 5000, 15000]) {
    const K = harmonicLimit(f, 48000);
    assert.ok(K * f <= 0.45 * 48000 || K === 1);
  }
});

test('staircase spectrum: sinc envelope and images of the 32-sample spectrum', () => {
  const nib = Array.from({ length: 32 }, (_, i) => Math.round(7.5 + 7.5 * Math.sin((2 * Math.PI * i) / 32)));
  const levels = nib.map((n) => DAC_TABLE[n]);
  const { re, im } = staircaseSpectrum(levels, 40);
  const mag = (k) => Math.hypot(re[k], im[k]);
  assert.ok(mag(1) > 0.2);
  assert.ok(mag(31) > 0.001 && mag(33) > 0.001, 'images around 32f');
  assert.ok(mag(31) < mag(1) / 20);
});

test('vowel ROM (invented contents) is 5 x 32 x 4 bits', () => {
  assert.equal(VOWEL_ROM.length, 5);
  for (const r of VOWEL_ROM) { assert.equal(r.length, 32); for (const x of r) assert.ok(x >= 0 && x <= 15); }
});
