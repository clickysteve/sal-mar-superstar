// MIDI and computer-keyboard mapping. The Sal-Mar had no keyboard; notes are
// mapped onto the macro layer (transposition + phrase restart of the selected
// orchestra), see docs/03 §8. RECONSTRUCTED/INVENTED mapping.

export function parseMidi(data) {
  const [st, d1 = 0, d2 = 0] = data;
  const type = st & 0xf0, channel = st & 0x0f;
  if (type === 0x90 && d2 > 0) return { type: 'noteon', channel, note: d1, vel: d2 / 127 };
  if (type === 0x80 || (type === 0x90 && d2 === 0)) return { type: 'noteoff', channel, note: d1 };
  if (type === 0xb0) return { type: 'cc', channel, cc: d1, value: d2 / 127 };
  if (type === 0xe0) return { type: 'bend', channel, value: ((d2 << 7) | d1) / 8192 - 1 };
  return null;
}

// Channels 1-4 address orchestras A-D; any other channel addresses the
// orchestra currently shown on the time-shared panel.
export function orchestraFor(msg, selected) {
  return msg.channel < 4 ? msg.channel : selected;
}

// CC map -> list of [path, value] commands for the machine's generic setter.
export const CC_MAP = {
  1: { label: 'mixer offset (sub-audio timbre depth)', apply: (o, v) => [[`orch.${o}.subDepth.mix`, v * 8]] },
  74: { label: 'smoother perturbation', apply: (o, v) => [[`orch.${o}.voices.0.perturb`, v * 6 - 3], [`orch.${o}.voices.1.perturb`, v * 6 - 3]] },
  20: { label: 'tempo window', field: 'tempo', apply: (o, v) => [['field', o, 'tempo', Math.round(v * 7)]] },
  21: { label: 'spatial rate', field: 'dist.div', apply: (o, v) => [['field', o, 'dist.div', Math.round((1 - v) * 15)]] },
  22: { label: 'glissando depth', apply: (o, v) => [[`orch.${o}.subDepth.pitch`, v * 0.5]] },
  23: { label: 'crescendo depth', apply: (o, v) => [[`orch.${o}.subDepth.loud`, v * 6]] },
  7: { label: 'master', apply: (o, v) => [['master', v]] },
  91: { label: 'spring reverb', apply: (o, v) => [['reverbMix', v]] },
};

export function ccCommands(msg, selected) {
  const e = CC_MAP[msg.cc];
  if (!e) return [];
  return e.apply(orchestraFor(msg, selected), msg.value);
}

// Computer keyboard: two rows, like a tracker. z..m = C3..B3, q..u = C4..B4.
const LOWER = ['z', 's', 'x', 'd', 'c', 'v', 'g', 'b', 'h', 'n', 'j', 'm', ','];
const UPPER = ['q', '2', 'w', '3', 'e', 'r', '5', 't', '6', 'y', '7', 'u', 'i'];
export function keyToNote(key, octave = 0) {
  const k = key.toLowerCase();
  let i = LOWER.indexOf(k);
  if (i >= 0) return 48 + i + octave * 12;
  i = UPPER.indexOf(k);
  if (i >= 0) return 60 + i + octave * 12;
  return null;
}
