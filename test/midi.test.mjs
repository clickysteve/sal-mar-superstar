import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMidi, ccCommands, keyToNote, orchestraFor } from '../web/engine/midi.js';

test('note on/off, running-status zero-velocity note off', () => {
  assert.deepEqual(parseMidi([0x90, 60, 127]), { type: 'noteon', channel: 0, note: 60, vel: 1 });
  assert.equal(parseMidi([0x92, 60, 0]).type, 'noteoff');
  assert.equal(parseMidi([0x83, 60, 10]).type, 'noteoff');
  assert.equal(parseMidi([0xf8]), null);
});

test('channels 1-4 address orchestras, others the selected one', () => {
  assert.equal(orchestraFor({ channel: 2 }, 0), 2);
  assert.equal(orchestraFor({ channel: 9 }, 1), 1);
});

test('control changes produce machine commands', () => {
  const cmds = ccCommands(parseMidi([0xb0, 91, 127]), 0);
  assert.deepEqual(cmds, [['reverbMix', 1]]);
  const t = ccCommands(parseMidi([0xb1, 20, 127]), 0);
  assert.deepEqual(t, [['field', 1, 'tempo', 7]]);
  assert.deepEqual(ccCommands(parseMidi([0xb0, 5, 1]), 0), []);
});

test('computer keyboard rows', () => {
  assert.equal(keyToNote('z'), 48);
  assert.equal(keyToNote('q'), 60);
  assert.equal(keyToNote('Q'), 60);
  assert.equal(keyToNote('i', 1), 84);
  assert.equal(keyToNote('p'), null);
});
