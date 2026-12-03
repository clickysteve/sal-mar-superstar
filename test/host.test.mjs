// The engine host adapter (web/host.js): every command the interface sends, undo records,
// and that rendering through the host (as the AudioWorklet and WAV export do) is
// bit-identical to the reference audio of the engine itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EngineHost } from '../web/host.js';
import { PRESETS } from '../web/engine/presets.js';
import { fingerprint, readGolden } from '../tools/golden.mjs';

const golden = await readGolden();
const SR = golden.sampleRate;

test('host renders every demo patch exactly like the reference (worklet path: reset + build)', () => {
  const host = new EngineHost(SR);
  for (const p of PRESETS) {
    host.loadPreset(p.id);
    const [L, R] = host.render(golden.seconds);
    assert.equal(fingerprint({ L, R }).sha256, golden.presets[p.id].sha256, p.id);
  }
});

test('host renders a loaded patch file like the preset it was saved from', () => {
  const a = new EngineHost(SR, 'hierarchy');
  const patch = JSON.parse(JSON.stringify(a.patch()));
  const b = new EngineHost(SR, 'construction');
  b.loadPatch(patch);
  const fp = ([L, R]) => fingerprint({ L, R });
  const fa = fp(a.render(1)), fb = fp(b.render(1));
  assert.equal(fb.sha256, fa.sha256);
});

function roundTrip(host, cmd) {
  const before = JSON.stringify(host.patch());
  const rec = host.command(cmd);
  assert.ok(rec, `${cmd.type} should be undoable`);
  const after = JSON.stringify(host.patch());
  assert.notEqual(after, before, `${cmd.type} changed nothing`);
  host.command({ ...rec.undo });
  assert.equal(JSON.stringify(host.patch()), before, `undo of ${cmd.type} restores the patch`);
  host.command({ ...rec.redo });
  assert.equal(JSON.stringify(host.patch()), after, `redo of ${cmd.type} repeats it`);
  return rec;
}

test('undo and redo restore every kind of edit exactly', () => {
  const h = new EngineHost(SR, 'construction');
  roundTrip(h, { type: 'set', path: 'master', value: 0.123 });
  roundTrip(h, { type: 'set', path: 'orch.1.level', value: 0.5 });
  roundTrip(h, { type: 'set', path: 'supervisor.manual', value: [1, 0, 1, 0, 1, 0] });
  roundTrip(h, { type: 'set', path: 'outMode', value: 'concert' });
  const f = h.m.orch[2].field('v0.rest');
  roundTrip(h, { type: 'field', o: 2, id: 'v0.rest', value: (f.get() + 5) & 15 });
  roundTrip(h, { type: 'steer', o: 0, id: 'v1.rest', s: h.m.orch[0].steer['v1.rest'] === 'A' ? 'M' : 'A' });
  roundTrip(h, { type: 'mem', vi: 3, which: 'B', data: Array.from({ length: 32 }, (_, i) => i & 15) });
  roundTrip(h, { type: 'clockMem', o: 1, data: Array.from({ length: 32 }, () => 7) });
  roundTrip(h, { type: 'laneMem', o: 0, v: 1, lane: 'pitch', data: Array.from({ length: 16 }, (_, i) => 15 - i) });
  roundTrip(h, { type: 'ext', on: true });
  roundTrip(h, { type: 'extSet', key: 'listen', value: 0.7 });
  roundTrip(h, { type: 'ext', on: false });
});

test('loading a patch is undoable', () => {
  const h = new EngineHost(SR, 'construction');
  h.command({ type: 'set', path: 'master', value: 0.31 });
  const rec = h.command({ type: 'preset', id: 'vowels' });
  assert.equal(h.presetId, 'vowels');
  h.command(rec.undo);
  assert.equal(h.m.master, 0.31);
  assert.equal(h.presetId, 'construction');
});

test('performance gestures and no-op edits make no undo step', () => {
  const h = new EngineHost(SR, 'construction');
  assert.equal(h.command({ type: 'noteOn', o: 0, note: 64, vel: 0.8 }), null);
  assert.equal(h.command({ type: 'noteOff', o: 0, note: 64 }), null);
  assert.equal(h.command({ type: 'panic' }), null);
  assert.equal(h.command({ type: 'set', path: 'master', value: h.m.master }), null);
});

test('unknown commands and patches are refused with an error', () => {
  const h = new EngineHost(SR);
  assert.throws(() => h.command({ type: 'nonsense' }), /unknown command/);
  assert.throws(() => h.loadPreset('nope'), /unknown patch/);
  assert.throws(() => h.command({ type: 'load', patch: { format: 'something-else' } }));
});

test('edits of the same control share an undo key (one step per drag)', () => {
  const h = new EngineHost(SR);
  const a = h.command({ type: 'set', path: 'orch.0.level', value: 0.2 });
  const b = h.command({ type: 'set', path: 'orch.0.level', value: 0.3 });
  const c = h.command({ type: 'set', path: 'orch.1.level', value: 0.3 });
  assert.equal(a.key, b.key);
  assert.notEqual(a.key, c.key);
});

test('snapshot carries what the views draw', () => {
  const h = new EngineHost(SR, 'percussion');
  h.render(0.5);
  const s = h.snapshot();
  assert.equal(s.orch.length, 4);
  assert.equal(s.presetId, 'percussion');
  assert.ok('supervisor' in s && 'meters' in s && 'outMode' in s);
});
