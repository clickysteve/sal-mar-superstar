import test from 'node:test';
import assert from 'node:assert/strict';
import { Machine, SLAVE_PAIRS, PATCH_VERSION } from '../web/engine/machine.js';
import { PRESETS, buildPreset } from '../web/engine/presets.js';
import { enableExtensions, morphPatches, applyContinuous } from '../web/engine/extensions.js';
import { render, stats } from './helpers.mjs';

test('four orchestras, eight voices, percussion in two orchestras', () => {
  const m = new Machine(48000);
  assert.equal(m.orch.length, 4);
  assert.equal(m.voices.length, 8);
  assert.equal(m.orch.filter((o) => o.perc).length, 2);
});

test('slaving only from lower to higher clocks (Fig. 2)', () => {
  for (const [a, b] of SLAVE_PAIRS) assert.ok(a < b);
  assert.equal(SLAVE_PAIRS.length, 6);
});

test('slaved clock restarts on master ticks', () => {
  const m = new Machine(48000, 3);
  m.orch[0].setField('tempo', 3);
  m.orch[1].setField('tempo', 0);
  m.supervisor.manual = [1, 0, 0, 0, 0, 0];
  render(m, 3);
  assert.ok(m.orch[1].clock.ticks >= m.orch[0].clock.ticks, 'slave ticks at least as often as master');
  const free = new Machine(48000, 3);
  free.orch[1].setField('tempo', 0);
  render(free, 3);
  assert.ok(free.orch[1].clock.ticks < m.orch[1].clock.ticks);
});

test('every preset renders without NaN, within full scale, and audibly', () => {
  for (const p of PRESETS) {
    const m = new Machine(48000, 1969);
    p.build(m);
    const { L, R } = render(m, 4);
    const s = stats(L), r = stats(R);
    assert.equal(s.nan + r.nan, 0, p.id);
    assert.ok(s.peak <= 1 && r.peak <= 1, p.id);
    assert.ok(s.rms + r.rms > 0.005, `${p.id} is too quiet (${s.rms})`);
  }
});

test('deterministic: same seed gives identical output', () => {
  const a = new Machine(48000, 42), b = new Machine(48000, 42);
  const x = render(a, 1).L, y = render(b, 1).L;
  assert.deepEqual(x, y);
  const c = render(new Machine(48000, 43), 1).L;
  assert.notDeepEqual(x, c);
});

test('patch save/load round trip reproduces the sound exactly', () => {
  for (const p of PRESETS) {
    const patch = JSON.parse(JSON.stringify(buildPreset(p.id)));
    assert.equal(patch.format, 'salmar-patch');
    assert.equal(patch.version, PATCH_VERSION);
    const m1 = new Machine(48000).load(patch);
    const m2 = new Machine(48000, 1969); p.build(m2);
    assert.deepEqual(render(m1, 0.5).L, render(m2, 0.5).L, p.id);
    assert.deepEqual(JSON.parse(JSON.stringify(m1.toJSON())), JSON.parse(JSON.stringify(m2.toJSON())), p.id);
  }
});

test('mid-performance save captures the running state', () => {
  const m = new Machine(48000, 9);
  render(m, 2.3);
  const snap = JSON.parse(JSON.stringify(m.toJSON()));
  const m2 = new Machine(48000).load(snap);
  assert.deepEqual(m2.toJSON().orch[2].lanes, snap.orch[2].lanes);
});

test('patch validation', () => {
  const m = new Machine(48000);
  assert.throws(() => m.load({ format: 'other' }));
  assert.throws(() => m.load({ format: 'salmar-patch', version: PATCH_VERSION + 1 }));
});

test('steering: AUTO fields are rewritten by the macro generator, MANUAL fields are not', () => {
  const m = new Machine(48000, 5);
  const O = m.orch[0];
  O.setField('tempo', 5); O.setField('macro.div', 1);
  O.setField('v0.win', 3); O.setField('v1.win', 3);
  O.setSteer('v0.win', 'A');
  const seen = new Set();
  for (let i = 0; i < 40; i++) { render(m, 0.1); seen.add(O.vstate[0].win); }
  assert.ok(seen.size > 2, 'auto field changes');
  assert.equal(O.vstate[1].win, 3, 'manual field untouched');
});

test('extensions: detaching restores the historical engine exactly', () => {
  const a = new Machine(48000, 11), b = new Machine(48000, 11);
  enableExtensions(b, true);
  enableExtensions(b, false);
  assert.equal(b.extensions, null);
  assert.deepEqual(render(a, 0.5).L, render(b, 0.5).L);
});

test('extensions: direct play tunes voices to equal temperament (A440)', () => {
  const m = new Machine(48000, 2);
  const e = enableExtensions(m, true);
  e.setDirectPlay(true);
  for (const v of m.voices) v.toleranceOn = false;
  m.noteOn(0, 69, 1);
  render(m, 0.05);
  const f = m.voices.find((v) => v.loud.target > 0).freq;
  assert.ok(Math.abs(1200 * Math.log2(f / 440)) < 0.01, `f ${f}`);
});

test('extensions: listening + feedback + resonance stay numerically stable', () => {
  const m = new Machine(48000, 4);
  PRESETS[0].build(m);
  const e = enableExtensions(m, true);
  e.listen = 0.8; e.feedback = 3; e.setResonance(8);
  const { L } = render(m, 4);
  const s = stats(L);
  assert.equal(s.nan, 0);
  assert.ok(s.peak <= 1);
});

test('morph interpolates continuous parameters only', () => {
  const a = buildPreset('construction'), b = buildPreset('coupling');
  const mid = morphPatches(a, b, 0.25);
  assert.ok(Math.abs(mid.master - (a.master * 0.75 + b.master * 0.25)) < 1e-12);
  const m = new Machine(48000).load(a);
  applyContinuous(m, mid);
  assert.equal(m.master, mid.master);
});

test('generic setter and getter', () => {
  const m = new Machine(48000);
  assert.ok(m.set('orch.1.voices.0.perturb', 1.5));
  assert.equal(m.get('orch.1.voices.0.perturb'), 1.5);
  assert.ok(!m.set('orch.9.level', 1));
  assert.ok(!m.set('nonsense', 1));
});
