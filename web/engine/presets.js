import { Machine } from './machine.js';
import { MODE_WINDOW, MODE_INHIBIT, MODE_NOISE, MODE_BOTH, DEST_PITCH, DEST_MIXER, DEST_AMP, DEST_FILTER } from './voice.js';
import { RIGHT, LEFT, HOLD } from './fsr.js';
import { PIECES } from './pieces.js';

// Demo patches. Each is built by code against a freshly reset machine, so a
// preset is just "seed + a sequence of panel operations", like a performer's
// setup. `historical: true` means the patch uses only documented or
// reconstructed mechanisms (no INVENTED conveniences such as envSync, no
// Extensions).

const each = (m, fn) => m.orch.forEach((O, o) => fn(O, o));
const voices = (O, fn) => O.voices.forEach((v, i) => fn(v, i, O.lanes[i]));

function lane(L, opts) {
  if (opts.taps !== undefined) L.gen.taps = opts.taps;
  if (opts.mode !== undefined) L.gen.mode = opts.mode;
  if (opts.load !== undefined) { L.gen.loadWord = opts.load; L.gen.load(); }
  if (opts.modulus !== undefined) L.modulus = opts.modulus;
  if (opts.live !== undefined) L.live = opts.live;
  if (opts.window) { L.windowOn = true; [L.lo, L.hi] = opts.window; }
  if (opts.window === null) L.windowOn = false;
  if (opts.mem) for (let i = 0; i < 16; i++) L.mem[i] = opts.mem[i % opts.mem.length] & 15;
  if (opts.mem && opts.live === undefined) L.live = false;
}

export const DEMOS = [
  {
    id: 'construction',
    name: 'Construction',
    historical: true,
    description: 'All four orchestras at different tempi. Pitch windows of A and C are steered by their macro generators, so the operator hears the micro sequences being re-centred every few beats. Percussion in A.',
    build(m) {
      m.name = 'Construction';
      const tempi = [4, 3, 5, 2];
      const wins = [[3, 4], [2, 3], [4, 5], [1, 2]];
      each(m, (O, o) => {
        O.setField('tempo', tempi[o]);
        O.setField('macro.div', [6, 8, 5, 12][o]);
        O.transposeV = [0, -0.5, 0.25, -1][o];
        O.send = 0.3;
        voices(O, (v, i, L) => {
          O.setField(`v${i}.win`, wins[o][i]);
          O.setField(`v${i}.rest`, [3, 5, 2, 6][o]);
          O.setField(`v${i}.div`, i);
          v.fb = o < 2 ? 2 : 8; v.lr = [1.5, 8.5][i];
          v.perturb = -0.5 + 0.25 * o;
        });
      });
      for (const o of [0, 2]) {
        m.orch[o].setSteer('v0.win', 'A');
        m.orch[o].setSteer('v1.win', 'A');
        m.orch[o].setSteer('v1.pitch.taps', 'A');
      }
      const A = m.orch[0];
      A.perc.enabled = true;
      A.setField('perc.mod', 12);
      A.level = 0.9;
      m.orch[3].clock.lane.gen.mode = RIGHT; // D: non-uniform durations
      m.orch[3].setField('tempo.taps', 0b1001);
      m.master = 0.8;
      m.reverbMix = 0.35;
    },
  },
  {
    id: 'pitched-noise',
    name: 'Pitched Noise (C1C2 = 10)',
    historical: true,
    description: 'Memory B is in write-through: the PRNG feeds the DAC directly, clocked by the pitch counter, so noise acquires pitch. The timbre PLF crossfades into memory A, which is rewritten every time the mixer leaves it fully silent.',
    build(m) {
      m.name = 'Pitched Noise';
      each(m, (O, o) => {
        O.mute = o > 1;
        O.setField('tempo', [3, 2][o] ?? 3);
        voices(O, (v, i, L) => {
          v.mode = MODE_NOISE;
          O.setField(`v${i}.wmode`, MODE_NOISE);
          O.setField(`v${i}.win`, [2, 3, 1, 2][o]);
          v.ratio = 6; v.perturb = 0.5;
          lane(L.timbA, { taps: 0b1001, mode: RIGHT, load: 0b0001, window: null });
          lane(L.timbR, { window: [2, 8] });
          v.fb = 3; v.lr = i ? 8 : 2;
        });
      });
      m.master = 0.75;
      m.reverbMix = 0.4;
    },
  },
  {
    id: 'window-writes',
    name: 'Self-Rewriting Waveshapes (C1C2 = 00)',
    historical: true,
    description: 'Slow timbre envelopes sweep the mixer across both windows. Each time memory A (below 1 V) or B (above 9 V) is fully attenuated it is rewritten with new random data, so the timbre never repeats. Watch the memory displays lock and refill.',
    build(m) {
      m.name = 'Self-Rewriting Waveshapes';
      each(m, (O, o) => {
        O.setField('tempo', [2, 1, 2, 3][o]);
        O.transposeV = [-1, -2, 0, -1][o];
        O.send = 0.35;
        voices(O, (v, i, L) => {
          v.mode = MODE_WINDOW;
          O.setField(`v${i}.win`, [3, 3, 4, 2][o]);
          O.setField(`v${i}.rest`, 0);
          O.setField(`v${i}.div`, 2 + i);
          lane(L.timbA, { taps: 0b0110, mode: LEFT, mem: [0, 15, 1, 14, 0, 15, 7, 15, 0, 14, 1, 15, 0, 8, 15, 1] });
          lane(L.timbR, { mem: [3, 4, 2, 5, 3, 6, 2, 4], live: false, window: null });
          v.ratio = 10;
          v.fb = [1, 9, 1, 9][o]; v.lr = i ? 9 : 1;
        });
      });
      m.master = 0.8;
      m.reverbMix = 0.3;
    },
  },
  {
    id: 'hierarchy',
    name: 'Clock Hierarchy (supervisor AUTO)',
    historical: true,
    description: 'Clock A is slow; B, C and D run faster but are slaved to lower clocks by the supervisor, whose shift register rewrites the slaving matrix. Phrases restart whenever a master ticks; the pattern of who follows whom changes on its own.',
    build(m) {
      m.name = 'Clock Hierarchy';
      const tempi = [1, 4, 5, 6];
      each(m, (O, o) => {
        O.setField('tempo', tempi[o]);
        O.transposeV = [-1.5, 0, 0.5, 1][o];
        voices(O, (v, i, L) => {
          O.setField(`v${i}.win`, [2, 3, 3, 3][o]);
          O.setField(`v${i}.pitch.mod`, [16, 5, 7, 3][o]);
          O.setField(`v${i}.div`, i);
          O.setField(`v${i}.rest`, o === 0 ? 0 : 4);
          v.fb = o * 2.5; v.lr = i ? 7 : 3;
        });
      });
      m.orch[0].clock.lane.gen.mode = HOLD;
      m.supervisor.auto = true;
      m.supervisor.div = 4;
      m.master = 0.8;
      m.reverbMix = 0.3;
    },
  },
  {
    id: 'percussion',
    name: 'Two Percussion Ensembles',
    historical: true,
    description: 'Orchestras A and C each drive their 16-instrument percussion ensemble from recirculating instrument and intensity memories with different loop lengths (12 against 10), with sustained voices underneath.',
    build(m) {
      m.name = 'Two Percussion Ensembles';
      each(m, (O, o) => {
        O.setField('tempo', 5);
        O.mute = o === 1 || o === 3;
        voices(O, (v, i) => {
          O.setField(`v${i}.rest`, 10);
          O.setField(`v${i}.div`, 3);
          O.setField(`v${i}.win`, 2);
          v.perturb = -1;
        });
      });
      const A = m.orch[0], C = m.orch[2];
      A.perc.enabled = true; C.perc.enabled = true;
      A.setField('perc.mod', 12); C.setField('perc.mod', 10);
      C.perc.instLane.mem.set([11, 12, 13, 12, 10, 14, 13, 15, 11, 12, 10, 13, 14, 12, 15, 11]);
      C.perc.intLane.mem.set([9, 4, 7, 0, 12, 5, 8, 6, 9, 0, 11, 6, 8, 5, 13, 4]);
      A.perc.fb = 2; A.perc.lr = 2; C.perc.fb = 2; C.perc.lr = 8;
      C.setField('tempo', 5);
      lane(C.clock.lane, { mode: HOLD, load: 7 }); C.clock.lane.out = 7; C.clock.updateRate();
      m.master = 0.85;
      m.reverbMix = 0.25;
    },
  },
  {
    id: 'concert',
    name: 'Concert Ring (24 speakers)',
    historical: true,
    description: 'Concert mode: each orchestra feeds its own 24-gate bus. The six distribution registers (3,4,5,3,4,5 cells) and the commutating matrix send sound around, across and back through the virtual speaker ring.',
    build(m) {
      m.name = 'Concert Ring';
      m.outMode = 'concert';
      each(m, (O, o) => {
        O.setField('tempo', [3, 4, 2, 5][o]);
        O.setField('dist.div', [0, 1, 2, 0][o]);
        O.transposeV = [0, 0.5, -1, 1][o];
        voices(O, (v, i) => {
          O.setField(`v${i}.win`, [3, 3, 2, 4][o]);
          O.setField(`v${i}.rest`, 4);
          O.setField(`v${i}.div`, i + o % 2);
        });
        const D = O.dist;
        D.bits.fill(0);
        if (o === 0) { D.bits[0] = 1; }
        if (o === 1) { D.bits[3] = 1; D.bits[15] = 1; D.dir = -1; }
        if (o === 2) {
          D.bits[7] = 1; D.bits[8] = 1;
          D.matrix = [0, 1, 2, 3, 4, 5].map((i) => [0, 1, 2, 3, 4, 5].map((j) => (j === (i + 3) % 6 ? 1 : 0)));
        }
        if (o === 3) {
          D.bits[12] = 1; D.bits[20] = 1; D.bits[21] = 1;
          D.matrix = [0, 1, 2, 3, 4, 5].map((i) => [0, 1, 2, 3, 4, 5].map((j) => (j === (i + 1) % 6 || j === (i + 2) % 6 ? 1 : 0)));
        }
      });
      m.orch[2].perc.enabled = true;
      m.orch[2].setField('perc.mod', 7);
      m.master = 0.6;
      m.reverbMix = 0.3;
    },
  },
  {
    id: 'balanced',
    name: 'Balanced Modulator (C1C2 = 11)',
    historical: true,
    description: 'Mode 11 writes the same data through both memories; since B is wired phase-inverted, the mixer becomes a balanced modulator whose output vanishes at 5 V. Leaving the mode leaves both memories holding one waveshape, ready for amplitude-modulation use in mode 01.',
    build(m) {
      m.name = 'Balanced Modulator';
      each(m, (O, o) => {
        O.mute = o > 1;
        O.setField('tempo', 2 + o);
        voices(O, (v, i, L) => {
          v.mode = MODE_BOTH;
          O.setField(`v${i}.wmode`, MODE_BOTH);
          O.setField(`v${i}.win`, 3);
          lane(L.timbA, { mem: [2, 13, 4, 11, 7, 8, 1, 14], live: false, window: null });
          lane(L.timbR, { mem: [5, 6, 4, 7], live: false, window: null });
          v.ratio = 8;
          v.lr = i ? 8 : 2;
        });
      });
      m.orch[0].setSteer('v0.wmode', 'A');
      m.orch[1].voices[1].mode = MODE_INHIBIT;
      m.orch[1].setField('v1.wmode', MODE_INHIBIT);
      m.master = 0.8;
    },
  },
  {
    id: 'coupling',
    name: 'Analogue Coupling',
    historical: true,
    description: 'Voices modulate each other in analogue form (p.15): A1 frequency-modulates A2, B1 sweeps B2\'s smoother, C2 amplitude-modulates C1, D1 pushes D2\'s mixer through the write windows. Audio-rate FM from a 32-step waveshape.',
    build(m) {
      m.name = 'Analogue Coupling';
      const routes = [[0, 1, DEST_PITCH, 0.6], [2, 3, DEST_FILTER, 1.5], [5, 4, DEST_AMP, 3], [6, 7, DEST_MIXER, 3]];
      each(m, (O, o) => {
        O.setField('tempo', [2, 3, 1, 2][o]);
        O.transposeV = [-1, -1.5, -0.5, -2][o];
        voices(O, (v, i) => { O.setField(`v${i}.win`, i ? 3 : 2); O.setField(`v${i}.div`, 1 + i); O.setField(`v${i}.rest`, 2); v.lr = i ? 7 : 3; v.fb = o * 3; });
      });
      for (const [src, dst, dest, depth] of routes) {
        const v = m.voices[dst];
        v.modSrc = src; v.modDest = dest; v.modDepth = depth;
      }
      m.voices[1].ratio = 16;
      m.master = 0.75;
      m.reverbMix = 0.3;
    },
  },
  {
    id: 'twenty-edo',
    name: 'Microtonal Orchestras (16 to 20 steps per octave)',
    historical: true,
    description: 'The pitch converter divides the octave into 12, 16, 20 or any number of steps between 16 and 20 (p.26). Here each orchestra uses a different division (12, 16, 18, 20), with sub-audio glissandi from the clock waveshapes.',
    build(m) {
      m.name = 'Microtonal Orchestras';
      const edos = [12, 16, 18, 20];
      each(m, (O, o) => {
        O.setField('tempo', [3, 2, 3, 2][o]);
        O.subDepth.pitch = [0, 0.15, 0.08, 0.25][o];
        O.clock.glide = 1.2;
        voices(O, (v, i) => {
          v.edo = edos[o];
          O.setField(`v${i}.win`, Math.round(48 / 16 * edos[o] / 12));
          O.setField(`v${i}.div`, i + 1);
          O.setField(`v${i}.rest`, 3);
          v.lr = (o + i * 4) * 1.2; v.fb = 5;
        });
      });
      m.master = 0.8;
      m.reverbMix = 0.4;
    },
  },
  {
    id: 'vowels',
    name: 'Vowel ROM (invented contents)',
    historical: false,
    description: 'The central ROM holds vowel waveshapes for speech-like sounds (p.37); its contents are undocumented, so these five tables are INVENTED from textbook formants. Envelope clock-sync (INVENTED) articulates syllables.',
    build(m) {
      m.name = 'Vowel ROM';
      each(m, (O, o) => {
        O.mute = o === 3;
        O.envSync = true;
        O.setField('tempo', [3, 2, 4][o] ?? 3);
        O.transposeV = [-1, -1.5, -0.5][o] ?? 0;
        voices(O, (v, i, L) => {
          v.source = 1 + ((o * 2 + i) % 5);
          v.mode = MODE_NOISE;
          O.setField(`v${i}.wmode`, MODE_NOISE);
          O.setField(`v${i}.win`, 2);
          lane(L.timbA, { mem: [4, 6, 3, 7, 5, 2, 6, 4], live: false, window: null });
          lane(L.loudR, { window: [4, 9] });
          v.ratio = 24;
          v.lr = i ? 7 : 3;
        });
      });
      m.master = 0.8;
      m.reverbMix = 0.35;
    },
  },
];

// Demonstrations keep their places (PRESETS[0] is Construction); the menus list pieces first.
export const PRESETS = [...DEMOS, ...PIECES];

export function buildPreset(id, sr = 48000) {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`unknown preset ${id}`);
  const m = new Machine(sr, 1969);
  p.build(m);
  const patch = m.toJSON();
  patch.description = p.description;
  patch.historical = p.historical;
  patch.presetId = id;
  return patch;
}

