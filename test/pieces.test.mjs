// The pieces: each stays in its scale, starts on its first note, and survives save and load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Machine } from '../web/engine/machine.js';
import { PIECES } from '../web/engine/pieces.js';
import { PRESETS, buildPreset } from '../web/engine/presets.js';

const NAMES = 'C C# D D# E F F# G G# A A# B'.split(' ');
// Pitch classes each 12-step piece may use (concert pitch).
const SCALES = {
  hexatonic: ['C', 'D#', 'E', 'G', 'G#', 'B'],
  'night-shift': ['C', 'D', 'E', 'G', 'A'],
  clave: ['C', 'D', 'E', 'F', 'G', 'G#', 'A', 'B'], // A minor with the raised seventh
  'tempo-canon': ['C', 'D', 'E', 'G', 'A', 'B'], // C pentatonic, and G pentatonic in D
  'shifting-loops': ['D', 'E', 'G', 'A', 'B'],
};

const pitchClass = (hz) => NAMES[(((Math.round(12 * Math.log2(hz / 440)) + 9) % 12) + 12) % 12];

function play(m, secs, onBlock) {
  const B = 128, l = new Float32Array(B), r = new Float32Array(B);
  for (let i = 0; i < secs * m.sr; i += B) { m.process(l, r, B); onBlock(m); }
}

test('pieces are listed as pieces, after the demonstrations', () => {
  assert.equal(PRESETS[0].id, 'construction');
  assert.deepEqual(PRESETS.filter((p) => p.kind === 'piece').map((p) => p.id), PIECES.map((p) => p.id));
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length, 'ids are unique');
});

for (const [id, scale] of Object.entries(SCALES)) {
  test(`${id} stays in its scale`, () => {
    const m = new Machine(48000, 1969);
    PIECES.find((p) => p.id === id).build(m);
    const heard = new Set();
    play(m, 20, () => { for (const v of m.voices) if (v.gain > 1e-3) heard.add(pitchClass(v.freq)); });
    const stray = [...heard].filter((pc) => !scale.includes(pc));
    assert.deepEqual(stray, [], `${id} sounded ${stray.join(', ')}`);
  });
}

test('slendro stays on every fourth step of 20 to the octave', () => {
  const m = new Machine(48000, 1969);
  PIECES.find((p) => p.id === 'slendro').build(m);
  play(m, 10, () => {
    for (const v of m.voices) {
      if (v.gain < 1e-3) continue;
      const steps = (v.word / v.edo + v.transposeV) * 20; // 20-step volts above 20 Hz
      assert.ok(Math.abs(steps / 4 - Math.round(steps / 4)) < 1e-9, `step ${steps}`);
    }
  });
});

test('every voice starts on the first note of its pitch memory', () => {
  for (const p of PIECES) {
    const m = new Machine(48000, 1969);
    p.build(m);
    m.orch.forEach((O) => O.voices.forEach((voice, v) => {
      const L = O.lanes[v].pitch;
      assert.equal(voice.word & 15, L.live ? L.out : L.mem[L.addr], `${p.id} ${O.name}${v + 1}`);
    }));
  }
});

test('a saved piece reopens on the same notes', () => {
  for (const p of PIECES) {
    const patch = JSON.parse(JSON.stringify(buildPreset(p.id)));
    const m = new Machine(48000).load(patch);
    const ref = new Machine(48000, 1969); p.build(ref);
    assert.deepEqual(m.voices.map((v) => v.word), ref.voices.map((v) => v.word), p.id);
  }
});
