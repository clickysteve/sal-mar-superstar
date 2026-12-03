import test from 'node:test';
import assert from 'node:assert/strict';
import { Percussion, INSTRUMENTS } from '../web/engine/percussion.js';
import { Distribution, REG_START } from '../web/engine/spatial.js';
import { REGISTER_LENGTHS, N_SPEAKERS } from '../web/engine/constants.js';
import { zeroCrossFreq } from './helpers.mjs';

test('16 instruments; bongo tuned from the documented R and C values', () => {
  assert.equal(INSTRUMENTS.length, 16);
  const bongo = INSTRUMENTS.find((x) => x[0].startsWith('bongo (doc'));
  assert.ok(Math.abs(bongo[1] - 197) < 1, `bongo ${bongo[1]}`);
  assert.ok(Math.abs(bongo[2] - 0.061) < 0.001);
});

test('triggered instrument rings at its frequency and decays smoothly to zero', () => {
  const sr = 48000, p = new Percussion(sr);
  p.enabled = true;
  const idx = INSTRUMENTS.findIndex((x) => x[0].startsWith('bongo (doc'));
  p.instLane.mem.fill(idx); p.intLane.mem.fill(15);
  p.step();
  const x = new Float32Array(sr);
  for (let i = 0; i < sr; i++) x[i] = p.process();
  const f = zeroCrossFreq(x.subarray(200, 4000), sr);
  assert.ok(Math.abs(f - INSTRUMENTS[idx][1]) / INSTRUMENTS[idx][1] < 0.03, `f ${f}`);
  const early = Math.max(...x.subarray(0, 2000).map(Math.abs));
  const late = Math.max(...x.subarray(sr / 2).map(Math.abs));
  assert.ok(early > 0.1 && late === 0, `early ${early} late ${late}`);
  assert.ok(!p.inst[idx].active);
});

test('intensity 0 is a rest; pattern memory recirculates with its modulus', () => {
  const p = new Percussion(48000);
  p.enabled = true;
  p.modulus = 3;
  p.instLane.mem.set([1, 2, 3, 4]); p.intLane.mem.set([15, 0, 9, 9]);
  const hits = [];
  for (let i = 0; i < 6; i++) { p.step(); hits.push(p.lastHit); }
  assert.deepEqual(hits, [1, -1, 3, 1, -1, 3]);
});

test('distribution registers have lengths 3,4,5,3,4,5 (24 cells)', () => {
  assert.equal(REGISTER_LENGTHS.reduce((a, b) => a + b), N_SPEAKERS);
  assert.deepEqual(REG_START, [0, 3, 7, 12, 15, 19]);
});

test('ring matrix: a single lit cell visits all 24 speakers and returns', () => {
  const d = new Distribution(48000);
  d.load(Array.from({ length: 24 }, (_, i) => (i === 0 ? 1 : 0)));
  const seen = new Set();
  for (let i = 0; i < 24; i++) { seen.add(d.bits.indexOf(1)); d.shift(); }
  assert.equal(seen.size, 24);
  assert.equal(d.bits.indexOf(1), 0);
  d.dir = -1; d.shift(); d.dir = 1; d.shift();
  assert.equal(d.bits.indexOf(1), 0, 'reverse then forward returns');
});

test('matrix fan-out duplicates a sound into several registers (OR join)', () => {
  const d = new Distribution(48000);
  d.matrix = d.matrix.map((r, i) => r.map((_, j) => (i === 0 && (j === 1 || j === 3) ? 1 : 0)));
  d.load(Array.from({ length: 24 }, (_, i) => (i === 2 ? 1 : 0)));
  d.shift();
  assert.equal(d.bits[3], 1);
  assert.equal(d.bits[12], 1);
  assert.equal(d.bits.reduce((a, b) => a + b), 2);
});

test('audio gates: 12 ms RC', () => {
  const d = new Distribution(48000);
  d.load(Array.from({ length: 24 }, (_, i) => (i === 5 ? 1 : 0)));
  d.levels.fill(0);
  for (let i = 0; i < 36; i++) d.smooth(16); // 576 samples = 12 ms
  assert.ok(Math.abs(d.levels[5] - (1 - Math.exp(-1))) < 0.01);
});
