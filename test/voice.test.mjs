import test from 'node:test';
import assert from 'node:assert/strict';
import { Voice, MODE_WINDOW, MODE_INHIBIT, MODE_NOISE, MODE_BOTH } from '../web/engine/voice.js';
import { CentralPRNG } from '../web/engine/rng.js';
import { splitter } from '../web/engine/filters.js';

function makeVoice(mode, w) {
  const v = new Voice(48000, new CentralPRNG(3), 0, null);
  v.mode = mode;
  v.word = 60;
  v.timbre.frozen = true; v.timbre.value = w;
  v.loud.frozen = true; v.loud.value = 10;
  return v;
}
const run = (v, n) => { let s = 0; for (let i = 0; i < n; i++) s += Math.abs(v.process(0, 0, 0, 0, 0, false)); return s / n; };

test('mixer splitter: fully off below 1 V, fully on above 9 V, monotonic', () => {
  assert.equal(splitter(0), 0);
  assert.equal(splitter(1), 0);
  assert.equal(splitter(9), 1);
  assert.equal(splitter(10), 1);
  assert.ok(Math.abs(splitter(5) - 0.5) < 1e-9);
  let prev = -1;
  for (let v = 0; v <= 10; v += 0.01) { const y = splitter(v); assert.ok(y >= prev - 1e-12); prev = y; }
});

test('C1C2 = 00: memories are written only inside their windows', () => {
  const v = makeVoice(MODE_WINDOW, 5);
  const a0 = Array.from(v.memA), b0 = Array.from(v.memB);
  run(v, 48000);
  assert.deepEqual(Array.from(v.memA), a0, 'A unchanged in linear region');
  assert.deepEqual(Array.from(v.memB), b0, 'B unchanged in linear region');
  v.timbre.value = 0.5; run(v, 4800); v.timbre.value = 5; run(v, 10);
  assert.notDeepEqual(Array.from(v.memA), a0, 'A rewritten below 1 V');
  assert.deepEqual(Array.from(v.memB), b0, 'B protected below 1 V');
  const a1 = Array.from(v.memA);
  v.timbre.value = 9.5; run(v, 4800); v.timbre.value = 5; run(v, 10);
  assert.notDeepEqual(Array.from(v.memB), b0, 'B rewritten above 9 V');
  assert.deepEqual(Array.from(v.memA), a1, 'A protected above 9 V');
});

test('a memory being written is inaudible (mixer fully attenuates it)', () => {
  const v = makeVoice(MODE_WINDOW, 0.5);
  run(v, 2000);
  assert.equal(v.mixG, 0);
  v.timbre.value = 9.5; run(v, 10);
  assert.equal(v.mixG, 1);
});

test('C1C2 = 01: no writes at any mixer voltage', () => {
  const v = makeVoice(MODE_INHIBIT, 0.2);
  const a0 = Array.from(v.memA), b0 = Array.from(v.memB);
  run(v, 4800); v.timbre.value = 9.8; run(v, 4800); v.timbre.value = 5; run(v, 10);
  assert.deepEqual(Array.from(v.memA), a0);
  assert.deepEqual(Array.from(v.memB), b0);
});

test('C1C2 = 10: B write-through gives pitched noise, B memory refilled', () => {
  const v = makeVoice(MODE_NOISE, 9.5);
  const level = run(v, 9600);
  assert.ok(level > 0.01);
  assert.ok(v.wB.active, 'B write window open');
});

test('C1C2 = 11: balanced modulator, null at 5 V, both memories equal afterwards', () => {
  const v = makeVoice(MODE_BOTH, 5);
  run(v, 2000);
  const nullLevel = run(v, 4800);
  v.timbre.value = 8;
  const fullLevel = run(v, 4800);
  assert.ok(nullLevel < 1e-6, `null ${nullLevel}`);
  assert.ok(fullLevel > 0.01);
  v.mode = MODE_INHIBIT; run(v, 100);
  assert.deepEqual(Array.from(v.memA), Array.from(v.memB));
});

test('attenuator: 50 dB over 0..10 V, squelch below 30 mV', () => {
  const v = makeVoice(MODE_INHIBIT, 5);
  v.loud.value = 10; run(v, 10); const g10 = v.gain;
  v.loud.value = 0; run(v, 10); const g0 = v.gain;
  v.loud.value = 5; run(v, 10); const g5 = v.gain;
  assert.ok(Math.abs(g10 - 1) < 1e-6);
  assert.equal(g0, 0);
  assert.ok(Math.abs(20 * Math.log10(g5) + 25) < 0.01);
  v.loud.value = 0.02; run(v, 10); assert.equal(v.gain, 0);
});

test('smoother corner tracks pitch (constant timbre across pitch)', () => {
  const v = makeVoice(MODE_INHIBIT, 5);
  v.word = 40; run(v, 10); const r1 = v.fc / v.freq;
  v.word = 70; run(v, 10); const r2 = v.fc / v.freq;
  assert.ok(Math.abs(r1 - r2) < 1e-6);
});
