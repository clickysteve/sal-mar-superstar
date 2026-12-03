// The application modules that run without a browser: undo history, keys, preferences,
// patch files, palettes, interface scale, MIDI input (with a fake Web MIDI), and WAV export
// through Slop Factory Core, checked against the engine's own output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History } from '../web/app/history.js';
import { KEYS, findKey, chordLabel, matches } from '../web/app/keys.js';
import { Prefs, DEFAULTS } from '../web/app/prefs.js';
import { parsePatch, patchFileName, wavFileName, PATCH_FORMAT } from '../web/app/files.js';
import { PALETTE_CONFIG, SALMAR_ROLES, palettes } from '../web/app/palette.js';
import { contrastWarnings, completeColors, SHARED_ROLES } from '@slopfactory/core/palette';
import { encodeWav16, levelStats, wavInfo } from '@slopfactory/core/export';
import { snapScale, SCALES } from '../web/app/scale.js';
import { MidiInput } from '../web/app/midi-input.js';
import { EngineHost } from '../web/host.js';
import { keyToNote } from '../web/engine/midi.js';

test('history: undo and redo walk the stack; a new edit clears redo', () => {
  const h = new History();
  h.push({ label: 'a', key: 'k1', undo: { u: 1 }, redo: { r: 1 } });
  h.push({ label: 'b', key: 'k2', undo: { u: 2 }, redo: { r: 2 } });
  assert.equal(h.undoLabel, 'b');
  assert.deepEqual(h.undo(), { u: 2 });
  assert.equal(h.redoLabel, 'b');
  assert.deepEqual(h.redo(), { r: 2 });
  h.undo();
  h.push({ label: 'c', key: 'k3', undo: { u: 3 }, redo: { r: 3 } });
  assert.equal(h.canRedo, false);
  assert.deepEqual(h.undo(), { u: 3 });
  assert.deepEqual(h.undo(), { u: 1 });
  assert.equal(h.undo(), null);
});

test('history: a drag on one control is one step (same key, quick succession)', () => {
  let t = 0;
  const h = new History({ now: () => t, mergeMs: 1000 });
  h.push({ label: 'level', key: 'set:master', undo: { v: 0.1 }, redo: { v: 0.2 } });
  t = 300; h.push({ label: 'level', key: 'set:master', undo: { v: 0.2 }, redo: { v: 0.5 } });
  t = 600; h.push({ label: 'level', key: 'set:master', undo: { v: 0.5 }, redo: { v: 0.7 } });
  assert.equal(h.undoStack.length, 1);
  assert.deepEqual(h.undo(), { v: 0.1 }, 'undo goes back to before the drag');
  assert.deepEqual(h.redo(), { v: 0.7 }, 'redo repeats the whole drag');
  t = 5000; h.push({ label: 'level', key: 'set:master', undo: { v: 0.7 }, redo: { v: 0.9 } });
  assert.equal(h.undoStack.length, 2, 'a later edit is a new step');
});

test('history: the stack is limited', () => {
  const h = new History({ limit: 3 });
  for (let i = 0; i < 10; i++) h.push({ label: `${i}`, key: `k${i}`, undo: i, redo: i });
  assert.equal(h.undoStack.length, 3);
});

const ev = (o) => ({ key: '', code: '', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...o });
test('keys: every command has a unique chord and a label', () => {
  const seen = new Set();
  for (const k of KEYS) {
    assert.ok(k.label && k.group, k.id);
    for (const ch of k.keys) {
      const s = JSON.stringify(ch);
      assert.ok(!seen.has(s), `chord used twice: ${s}`);
      seen.add(s);
      assert.ok(chordLabel(ch, true) && chordLabel(ch, false));
    }
  }
});

test('keys: ⌘ on the Mac and Ctrl elsewhere; ⌥ letters by physical key', () => {
  assert.equal(findKey(ev({ key: 'z', code: 'KeyZ', metaKey: true }), true).id, 'undo');
  assert.equal(findKey(ev({ key: 'z', code: 'KeyZ', ctrlKey: true }), false).id, 'undo');
  assert.equal(findKey(ev({ key: 'z', code: 'KeyZ', ctrlKey: true }), true), undefined, 'Ctrl is not ⌘ on the Mac');
  assert.equal(findKey(ev({ key: 'Z', code: 'KeyZ', metaKey: true, shiftKey: true }), true).id, 'redo');
  assert.equal(findKey(ev({ key: '˙', code: 'KeyH', altKey: true }), true).id, 'shortcuts', '⌥H types ˙ on a Mac');
  assert.equal(findKey(ev({ key: ' ', code: 'Space' }), true).id, 'audio');
  assert.equal(findKey(ev({ key: '?', code: 'Slash', shiftKey: true }), true).id, 'shortcuts');
  assert.equal(findKey(ev({ key: '[', code: 'BracketLeft' }), true).id, 'octDown');
  assert.equal(chordLabel({ key: 'KeyZ', mod: true, shift: true }, true), '⇧⌘Z');
  assert.equal(chordLabel({ key: 'KeyZ', mod: true, shift: true }, false), 'Ctrl+Shift+Z');
  assert.equal(matches(ev({ key: 'o', code: 'KeyO' }), { key: 'KeyO', mod: true }, true), false);
});

test('keys: the steering keys are not taken by any command', () => {
  for (const k of 'zsxdcvgbhnjm,q2w3er5t6y7ui') {
    assert.notEqual(keyToNote(k), null, k);
    assert.equal(findKey(ev({ key: k, code: /\d/.test(k) ? `Digit${k}` : k === ',' ? 'Comma' : `Key${k.toUpperCase()}` }), true), undefined, k);
  }
});

function memoryStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
test('prefs: kept between sessions, wrong types ignored, works without storage', () => {
  const s = memoryStore();
  const a = new Prefs(s);
  a.set('uiScale', 1.5); a.set('zoom', 'sound');
  s.setItem('salmar.tips', '"yes"'); // wrong type
  const b = new Prefs(s);
  assert.equal(b.get('uiScale'), 1.5);
  assert.equal(b.get('zoom'), 'sound');
  assert.equal(b.get('tips'), DEFAULTS.tips);
  const none = new Prefs(null);
  none.set('zoom', 'panel');
  assert.equal(none.get('zoom'), 'panel');
  assert.equal(none.persistent, false);
  assert.equal(none.storeSlot('x', {}), false);
});

test('prefs: stored patches keep the key of the first version', () => {
  const s = memoryStore();
  s.setItem('salmar.slots', JSON.stringify({ old: { format: PATCH_FORMAT, name: 'old' } }));
  const p = new Prefs(s);
  assert.deepEqual(Object.keys(p.slots()), ['old']);
  p.storeSlot('new', { name: 'new' });
  p.deleteSlot('old');
  assert.deepEqual(Object.keys(p.slots()), ['new']);
});

test('files: patch files round-trip; anything else is refused in words', () => {
  const host = new EngineHost(48000, 'percussion');
  const text = JSON.stringify(host.patch());
  assert.equal(parsePatch(text).format, PATCH_FORMAT);
  assert.throws(() => parsePatch('{nope'), /not JSON/);
  assert.throws(() => parsePatch('{"format":"emmm-song"}'), /not a Sal-Mar Superstar patch/);
  assert.equal(patchFileName('Two Percussion Ensembles'), 'two-percussion-ensembles.salmar.json');
  assert.equal(wavFileName('Construction', 30), 'sal-mar-superstar_construction_30s.wav', 'Core\'s naming: parts joined by underscores');
});

test('palettes: shared roles first, every built-in readable, Classic is the default', () => {
  assert.deepEqual(SALMAR_ROLES.slice(0, SHARED_ROLES.length).map((r) => r.id), SHARED_ROLES.map((r) => r.id));
  for (const p of PALETTE_CONFIG.builtIns) {
    const c = completeColors(PALETTE_CONFIG, p.colors);
    assert.deepEqual(contrastWarnings(PALETTE_CONFIG, c), [], `${p.name} has low-contrast roles`);
  }
  assert.equal(PALETTE_CONFIG.builtIns[0].name, 'Classic');
  assert.equal(palettes().selected.id, PALETTE_CONFIG.builtIns[0].id);
});

test('scale: values snap to the offered sizes', () => {
  assert.equal(snapScale(1.04), 1);
  assert.equal(snapScale(3), SCALES[SCALES.length - 1]);
  assert.equal(snapScale('big'), 1);
});

function fakeMidi() {
  const listeners = [];
  const mk = (id, name) => ({ id, name, manufacturer: 'test', state: 'connected', onmidimessage: null, addEventListener: (t, f) => listeners.push([id, f]), removeEventListener: () => {} });
  const inputs = new Map([['in1', mk('in1', 'Keys')], ['in2', mk('in2', 'Pads')]]);
  const access = { inputs, onstatechange: null };
  return { nav: { requestMIDIAccess: async () => access }, access, fire: (id, data) => { const p = inputs.get(id); if (p.onmidimessage) p.onmidimessage({ data, timeStamp: 0 }); } };
}
test('MIDI input: all ports, one port, hot-plug, and a refusal', async () => {
  const f = fakeMidi();
  const got = [];
  const mi = new MidiInput({ nav: f.nav, onMessage: (d, t, id) => got.push([id, d[0]]) });
  assert.equal(mi.status(), 'MIDI OFF');
  assert.equal(await mi.enable(), 'ready');
  assert.deepEqual(mi.ports().map((p) => p.name), ['Keys', 'Pads']);
  f.fire('in1', [0x90, 60, 100]); f.fire('in2', [0x91, 60, 100]);
  assert.deepEqual(got, [['in1', 0x90], ['in2', 0x91]]);
  mi.select('in2');
  f.fire('in1', [0x90, 61, 100]); f.fire('in2', [0x92, 61, 100]);
  assert.deepEqual(got.slice(2), [['in2', 0x92]]);
  assert.equal(mi.status(), 'MIDI IN 1');
  f.access.inputs.get('in2').state = 'disconnected';
  f.access.onstatechange();
  assert.equal(mi.status(), 'MIDI: NO INPUT');
  const denied = new MidiInput({ nav: { requestMIDIAccess: async () => { throw new Error('nope'); } } });
  assert.equal(await denied.enable(), 'denied');
  assert.equal(denied.status(), 'MIDI BLOCKED');
  assert.equal(new MidiInput({ nav: {} }).status(), 'NO WEB MIDI');
});

test('WAV export: Core\'s encoder writes exactly what the engine renders', async () => {
  const sr = 48000, host = new EngineHost(sr, 'construction');
  const ch = host.render(2);
  const wav = await encodeWav16(ch, sr);
  const info = wavInfo(wav);
  assert.equal(info.sampleRate, sr);
  assert.equal(info.channels, 2);
  assert.equal(info.bitsPerSample, 16);
  assert.equal(info.frames, 2 * sr);
  const pcm = new DataView(wav.buffer, wav.byteOffset + info.dataOffset, info.dataBytes);
  let worst = 0;
  for (let i = 0; i < info.frames; i += 7) {
    for (let c = 0; c < 2; c++) {
      const want = Math.max(-1, Math.min(1, ch[c][i]));
      const got = pcm.getInt16((i * 2 + c) * 2, true) / 32767;
      worst = Math.max(worst, Math.abs(got - want));
    }
  }
  assert.ok(worst < 2 / 32767, `16-bit samples within one step of the engine (worst ${worst})`);
  assert.ok(!levelStats(ch).silent);
});
