import test from 'node:test';
import assert from 'node:assert/strict';
import { voltsToHz, pitchToHz, clockWordToHz, hzToWord, clampEdo } from '../web/engine/tuning.js';
import { Voice } from '../web/engine/voice.js';
import { CentralPRNG } from '../web/engine/rng.js';
import { zeroCrossFreq, cents } from './helpers.mjs';

test('1 V/octave from 20 Hz, clamped at 20 kHz (thesis pp.25-30)', () => {
  for (let v = 0; v <= 9.9; v += 0.37) assert.ok(Math.abs(voltsToHz(v) - 20 * 2 ** v) < 1e-9);
  assert.equal(voltsToHz(10.5), 20000);
  assert.ok(Math.abs(pitchToHz(0, 12) - 20) < 1e-12);
});

test('equal divisions: 12, 16, 20 and 16..20 steps per octave', () => {
  for (const edo of [12, 16, 17, 18, 19, 20]) {
    assert.ok(Math.abs(pitchToHz(edo, edo) / pitchToHz(0, edo) - 2) < 1e-12);
    const step = pitchToHz(1, edo) / pitchToHz(0, edo);
    assert.ok(Math.abs(Math.log2(step) - 1 / edo) < 1e-12);
  }
  assert.equal(clampEdo(13), 16);
  assert.equal(clampEdo(25), 20);
  assert.equal(clampEdo(12), 12);
});

test('hzToWord inverts pitchToHz', () => {
  for (let w = 0; w < 119; w += 7) assert.equal(hzToWord(pitchToHz(w, 12), 12), w); // below the 20 kHz clamp
});

test('duration clock range 0.1 Hz .. 100 Hz', () => {
  assert.ok(Math.abs(clockWordToHz(0) - 0.1) < 1e-12);
  assert.equal(clockWordToHz(127), 100);
  assert.ok(clockWordToHz(64) > clockWordToHz(63));
});

test('rendered voice fundamental within 1 cent of the pitch word', () => {
  const sr = 48000;
  for (const [word, edo] of [[36, 12], [57, 12], [80, 12], [100, 12], [64, 16], [77, 20]]) {
    const v = new Voice(sr, new CentralPRNG(7), 0, null);
    v.toleranceOn = false;
    v.word = word; v.edo = edo;
    const sine = Array.from({ length: 32 }, (_, i) => Math.round(7.5 + 7.5 * Math.sin((2 * Math.PI * i) / 32)));
    v.setMemory('A', sine); v.setMemory('B', sine.map((x) => 15 - x));
    v.mode = 1; // inhibit writes
    v.timbre.frozen = true; v.timbre.value = 5;
    v.loud.frozen = true; v.loud.value = 10;
    const n = sr;
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = v.process(0, 0, 0, 0, 0, false);
    const f = zeroCrossFreq(x.subarray(sr / 4), sr);
    const expect = pitchToHz(word, edo);
    assert.ok(Math.abs(cents(f, expect)) < 1, `word ${word}/${edo}: ${f.toFixed(3)} vs ${expect.toFixed(3)}`);
  }
});

test('component tolerance stays within the documented 0.2 %', () => {
  let r = 0.123;
  const rand = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  for (let i = 0; i < 200; i++) {
    const v = new Voice(48000, new CentralPRNG(1), i, rand);
    assert.ok(Math.abs(v.tolerance - 1) <= 0.002);
  }
});
