import test from 'node:test';
import assert from 'node:assert/strict';
import { PLF, rateCodeToVps, ampCodeToVolts } from '../web/engine/plf.js';

const timeTo = (p, cond, max = 48000 * 20) => { let n = 0; while (!cond() && n < max) { p.tick(); n++; } return n / p.sr; };

test('slew range 1 V/s .. 1 V/ms (thesis p.63)', () => {
  assert.equal(rateCodeToVps(0), 1);
  assert.ok(Math.abs(rateCodeToVps(15) - 1000) < 1e-9);
  assert.equal(ampCodeToVolts(15), 10);
});

test('attack time: 10 V at 1 V/ms takes 10 ms; decay is one octave faster', () => {
  const p = new PLF(48000, true);
  p.setWord(15, 15);
  const t = timeTo(p, () => p.value >= 10);
  assert.ok(Math.abs(t - 0.01) < 0.0005, `attack ${t}`);
  p.setWord(0, 15);
  const d = timeTo(p, () => p.value <= 0);
  assert.ok(Math.abs(d - 0.005) < 0.0005, `decay ${d}`);
});

test('non-envelope PLF has symmetric slews', () => {
  const p = new PLF(48000, false);
  p.setWord(15, 10);
  const up = timeTo(p, () => p.value >= 10);
  p.setWord(0, 10);
  const down = timeTo(p, () => p.value <= 0);
  assert.ok(Math.abs(up - down) < 0.001);
});

test('breakpoint reached -> request for the next word (self-clocked)', () => {
  const p = new PLF(48000, true);
  const words = [[12, 14], [3, 14], [9, 14]];
  let k = 0;
  p.request = () => words[k++ % 3];
  p.setWord(0, 15);
  timeTo(p, () => p.requests >= 4);
  assert.equal(p.requests, 4);
});
