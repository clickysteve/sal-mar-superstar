import test from 'node:test';
import assert from 'node:assert/strict';
import { nextState, nextStateN, stateGraph, periodFrom, Lane, inWindow, RIGHT, LEFT, HOLD, LOAD } from '../web/engine/fsr.js';

test('feedback = XOR of (Q AND select): maximal 15-step sequences exist', () => {
  assert.equal(periodFrom(1, 0b0011, RIGHT), 15);
  assert.equal(periodFrom(1, 0b1001, RIGHT), 15);
  assert.equal(periodFrom(1, 0b1001, LEFT), 15);
  assert.equal(periodFrom(1, 0b1100, LEFT), 15);
});

test('no sequence is longer than 2^n - 1 and all-zero is a fixed point', () => {
  for (const mode of [RIGHT, LEFT]) {
    for (let taps = 0; taps < 16; taps++) {
      const g = stateGraph(taps, mode);
      for (const c of g.cycles) assert.ok(c.length <= 15);
      assert.equal(nextState(0, taps, mode), 0);
    }
  }
});

test('left and right shifts give different families; hold and load', () => {
  let differ = 0;
  for (let t = 1; t < 16; t++) if (nextState(5, t, RIGHT) !== nextState(5, t, LEFT)) differ++;
  assert.ok(differ > 10);
  assert.equal(nextState(9, 0b0011, HOLD), 9);
  assert.equal(nextState(9, 0b0011, LOAD, 6), 6);
  assert.equal(nextStateN(0x81, 0x00, RIGHT, 0, 8), 0x40);
});

test('window detector asserts only for L <= X <= U (two 7485s)', () => {
  assert.ok(inWindow(4, 4, 9));
  assert.ok(inWindow(9, 4, 9));
  assert.ok(!inWindow(3, 4, 9));
  assert.ok(!inWindow(10, 4, 9));
});

test('lane: LIVE records, LOOP recirculates with programmable modulus', () => {
  const L = new Lane({ taps: 0b0011, mode: RIGHT, loadWord: 1, modulus: 5 });
  const live = [];
  for (let i = 0; i < 5; i++) live.push(L.advance());
  L.live = false;
  const loop = [];
  for (let i = 0; i < 10; i++) loop.push(L.advance());
  assert.deepEqual(loop, [...live, ...live]);
});

test('lane: rejected words hold the previous value', () => {
  const L = new Lane({ live: false, mem: [2, 9, 3, 12, 5, 1, 7, 8, 2, 9, 3, 12, 5, 1, 7, 8], windowOn: true, lo: 3, hi: 8 });
  L.out = 3;
  const outs = [];
  for (let i = 0; i < 8; i++) outs.push(L.advance());
  assert.deepEqual(outs, [3, 3, 3, 3, 5, 5, 7, 8]);
});
