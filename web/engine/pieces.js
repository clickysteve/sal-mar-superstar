import { MODE_INHIBIT } from './voice.js';
import { HOLD } from './fsr.js';

// Pieces: patches written as music rather than as demonstrations of one
// mechanism. Like the demo patches, each is "seed + panel operations" on a
// freshly reset machine, and uses only documented or reconstructed mechanisms
// unless `historical` is false (then the INVENTED part is named in the text).
//
// The musical moves are all ones the machine already has:
// - pitch memories in LOOP mode hold a scale or a melody, so the micro layer
//   recirculates chosen notes instead of generator output (p.90);
// - waveshape memories hold chosen shapes with writes inhibited (C1C2 = 01);
// - rhythm memories hold rest patterns, and rests articulate the notes;
// - duration words are chosen for musical ratios between orchestras
//   (12 clock steps = double speed, 7 steps = almost exactly 3:2);
// - the supervisor's manual slaving locks orchestras into one pulse.

// The pitch converter counts up from 20 Hz in steps of 1/edo volt, so its
// 12-step grid sits half a semitone away from A = 440 Hz. Transposing by half
// a step puts the grid on concert pitch: window 2 then starts on C3, window 3
// on E4 (a window is 16 steps, an octave and a major third in 12 steps).
const CONCERT = 0.5 / 12;

const each = (m, fn) => m.orch.forEach((O, o) => fn(O, o));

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
  if (opts.mem && opts.modulus === undefined) L.modulus = opts.mem.length;
  L.addr = 0;
  if (!L.live) L.out = L.mem[0];
}

// Duration clock held at one word: tempo window (3 MSBs) + held LSBs.
// Rate = 0.1 Hz x 2^(word/12): word 64 is 4.03 ticks a second.
function tempo(O, word) {
  O.setField('tempo', word >> 4);
  lane(O.clock.lane, { mode: HOLD, load: word & 15 });
  O.clock.lane.out = word & 15;
  O.clock.updateRate();
}

// Rest pattern for a voice: 'x' sounds, '.' rests (up to 16 steps).
function rhythm(O, v, pattern) {
  lane(O.lanes[v].rhythm, { mem: [...pattern].map((c) => (c === 'x' ? 15 : 0)) });
  O.setField(`v${v}.rest`, 1);
}

// Melody for a voice: micro steps above the voice's pitch window.
function melody(O, v, notes) { lane(O.lanes[v].pitch, { mem: notes }); }

// A 32-step, 16-level waveshape from harmonic amplitudes [a1, a2, ...].
export function shape(harmonics) {
  const raw = Array.from({ length: 32 }, (_, i) =>
    harmonics.reduce((s, a, k) => s + a * Math.sin((2 * Math.PI * (k + 1) * i) / 32), 0));
  const lo = Math.min(...raw), hi = Math.max(...raw);
  return raw.map((x) => Math.round(((x - lo) / (hi - lo)) * 15));
}

const SINE = shape([1]);
const FLUTE = shape([1, 0.25, 0.08]);
const ORGAN = shape([1, 0.5, 0.33, 0, 0.2]);
const REED = shape([1, 0, 0.33, 0, 0.2, 0, 0.14]);
const GLASS = shape([1, 0, 0, 0.45, 0, 0.3, 0, 0, 0.2]);

// Fixed waveshapes (writes inhibited), a timbre loop that leans towards
// memory A (mixer word near 10 V) and a smoother ratio.
function voiceTone(O, v, { a, b, ratio = 8, timbre = [13, 15, 12, 14], timbreRate = [3, 4, 2, 5] }) {
  const voice = O.voices[v], L = O.lanes[v];
  O.setField(`v${v}.wmode`, MODE_INHIBIT);
  voice.setMemory('A', a);
  voice.setMemory('B', b);
  voice.ratio = ratio;
  lane(L.timbA, { mem: timbre, window: null });
  lane(L.timbR, { mem: timbreRate, window: null });
}

// Loudness PLF: amplitude and rate loops (levels 0..15, rates 0 slow..15 fast).
function loudness(O, v, amps, rates) {
  const L = O.lanes[v];
  lane(L.loudA, { mem: amps, window: null });
  lane(L.loudR, { mem: rates, window: null });
}

// Silence a voice from the first sample (loudness target 0 V is squelched).
function silent(O, v) { loudness(O, v, [0], [15]); rhythm(O, v, '.'); }

// Start each voice on the first note of its pitch memory rather than on the
// power-on pitch word, which would sound until the first clock tick.
function prime(m) {
  each(m, (O) => O.voices.forEach((voice, v) => {
    const L = O.lanes[v].pitch;
    voice.word = ((O.vstate[v].win & 7) << 4) | ((L.live ? L.out : L.mem[L.addr]) & 15);
  }));
}

function percussion(O, inst, inten) {
  O.perc.enabled = true;
  O.perc.instLane.mem.set(inst);
  O.perc.intLane.mem.set(inten);
  O.perc.instLane.live = O.perc.intLane.live = false;
  O.setField('perc.mod', inst.length & 15);
}

// Supervisor in MANUAL with the given slaving pairs (indices into SLAVE_PAIRS:
// 0 A>B, 1 A>C, 2 A>D, 3 B>C, 4 B>D, 5 C>D).
function slave(m, ...pairs) {
  m.supervisor.auto = false;
  m.supervisor.manual = [0, 1, 2, 3, 4, 5].map((i) => (pairs.includes(i) ? 1 : 0));
}

export const PIECES = [
  {
    id: 'hexatonic',
    name: 'Hexatonic Drift',
    historical: true,
    kind: 'piece',
    description: 'A window is 16 steps, an octave and a major third. The augmented scale (C D# E G G# B) maps onto itself under a major third, so the same memories sound in every window and the macro generators can re-shape the phrases without ever leaving the mode. Slow organ chords, rising lines and a pulse in D.',
    build(m) {
      m.name = 'Hexatonic Drift';
      const lines = [
        [0, 3, 4, 7, 8, 11, 12, 15, 12, 11, 8, 7],
        [15, 12, 11, 8, 7, 4],
        [4, 7, 8, 11, 7, 3, 4, 0, 3],
        [0, 0, 8, 8, 4, 4, 12],
      ];
      each(m, (O, o) => {
        O.transposeV = CONCERT;
        O.send = 0.35;
        tempo(O, [52, 59, 64, 40][o]);
        O.setField('macro.div', [8, 6, 12, 4][o]);
        for (let v = 0; v < 2; v++) {
          O.setField(`v${v}.win`, [[2, 3], [3, 2], [3, 4], [1, 2]][o][v]);
          O.setField(`v${v}.div`, [[0, 1], [1, 3], [0, 1], [0, 0]][o][v]);
          melody(O, v, v ? lines[(o + 2) % 4] : lines[o]);
          voiceTone(O, v, { a: [ORGAN, FLUTE, GLASS, REED][o], b: SINE, ratio: [6, 8, 10, 5][o] });
          loudness(O, v, [12, 15, 13, 14, 11], [4, 6, 3, 5]);
          O.voices[v].lr = [[2, 7], [8, 3], [1, 9], [4, 6]][o][v];
          O.voices[v].fb = o < 2 ? 2 : 7;
        }
        rhythm(O, 0, ['xxxxxxx.', 'xxx.', 'xx.xx.x.', 'x'][o]);
        rhythm(O, 1, ['xxx.', 'xxxxxx..', 'x.xxx.', 'x'][o]);
        // the macro layer varies phrase lengths and rests, never the scale
        O.setSteer('v0.pitch.mod', 'A');
        if (o > 0) O.setSteer('v1.pitch.mod', 'A');
      });
      m.orch[3].level = 0.8;
      m.master = 0.65;
      m.reverbMix = 0.35;
    },
  },
  {
    id: 'slendro',
    name: 'Slendro Clockwork (invented envelopes)',
    historical: false,
    kind: 'piece',
    description: 'At 20 steps per octave, every fourth step is slendro, five equal steps to the octave, and a 16-step window moves four of them, so the whole piece stays in the scale. B and C interlock on one locked pulse, A plays the slow melody, and both percussion ensembles mark the cycle. Clock-synced envelopes (INVENTED) strike each note.',
    build(m) {
      m.name = 'Slendro Clockwork';
      each(m, (O, o) => {
        O.envSync = true;
        O.send = 0.3;
        tempo(O, [52, 64, 64, 40][o]);
        for (let v = 0; v < 2; v++) {
          const voice = O.voices[v];
          voice.edo = 20;
          O.setField(`v${v}.win`, [[5, 4], [6, 6], [6, 6], [3, 4]][o][v]);
          voiceTone(O, v, { a: GLASS, b: FLUTE, ratio: 12, timbre: [15, 14, 15, 13], timbreRate: [6] });
          loudness(O, v, [15, 13, 15, 12, 14], [11, 10, 11, 9]);
          voice.lr = [[3, 7], [1, 4], [9, 6], [5, 5]][o][v];
          voice.fb = o === 3 ? 6 : 2;
        }
      });
      const [A, B, C, D] = m.orch;
      // balungan (slow melody) in A, its octave shadow at half speed
      melody(A, 0, [8, 12, 4, 8, 0, 4, 12, 8]);
      melody(A, 1, [8, 4, 0, 12]);
      A.setField('v1.div', 1);
      // interlocking figuration: B and C share one pulse and fill each other's rests
      melody(B, 0, [0, 4, 8, 4, 0, 4, 8, 12]);
      rhythm(B, 0, 'x.x.x.xx');
      melody(C, 0, [8, 4, 12, 8, 12, 8, 4, 0]);
      rhythm(C, 0, '.x.x.x..');
      B.voices[1].transposeV = -0.8; C.voices[1].transposeV = -0.8;
      melody(B, 1, [0, 8]); B.setField('v1.div', 3);
      melody(C, 1, [12, 4]); C.setField('v1.div', 3); rhythm(C, 1, '.x');
      // low gong tones in D
      melody(D, 0, [0, 8, 4]); D.setField('v0.div', 3);
      melody(D, 1, [12]); D.setField('v1.div', 3); rhythm(D, 1, '.x');
      D.level = 0.9;
      // colotomic percussion: deep strokes in A, wood and claves on the fast pulse in C
      percussion(A, [0, 9, 9, 9, 5, 9, 9, 9, 2, 9, 9, 9, 5, 9, 9, 7],
        [15, 0, 9, 0, 12, 0, 9, 0, 14, 0, 9, 0, 12, 0, 10, 11]);
      percussion(C, [11, 10, 11, 10, 11, 13, 11, 10],
        [10, 8, 11, 8, 10, 12, 9, 8]);
      A.perc.lr = 5; A.perc.fb = 6; C.perc.lr = 7; C.perc.fb = 3;
      slave(m, 3); // B drives C: one pulse
      m.master = 1;
      m.reverbMix = 0.35;
    },
  },
  {
    id: 'night-shift',
    name: 'Night Shift',
    historical: true,
    kind: 'piece',
    description: 'Very slow clocks and long loudness ramps. Every pitch memory holds notes of one pentatonic scale, so the eight voices drift through chords that never clash. The smoothers stay dark, the sub-audio waveshapes open and close them, and the spring reverb carries the rest.',
    build(m) {
      m.name = 'Night Shift';
      // window 2 starts on C3, window 3 on E4: C major pentatonic in each
      const low = [0, 7, 4, 9, 2, 7, 12, 9];
      const high = [3, 5, 8, 0, 10, 3, 12, 5, 8];
      each(m, (O, o) => {
        O.transposeV = CONCERT;
        O.send = 0.55;
        tempo(O, [28, 25, 33, 21][o]);
        O.subDepth.filt = [0.6, 0.9, 0.5, 0.8][o];
        O.clock.glide = 2;
        for (let v = 0; v < 2; v++) {
          const voice = O.voices[v];
          const hi = (o + v) % 2 === 1;
          O.setField(`v${v}.win`, hi ? 3 : 2);
          O.setField(`v${v}.div`, v);
          melody(O, v, (hi ? high : low).map((_, i, a) => a[(i * (o + 2) + v * 3) % a.length]));
          voiceTone(O, v, { a: [FLUTE, SINE, ORGAN, FLUTE][o], b: SINE, ratio: hi ? 3 : 4, timbre: [10, 15, 12], timbreRate: [1, 2, 1] });
          loudness(O, v, [14, 9, 15, 11, 13, 8], [2, 1, 3, 1, 2]);
          voice.perturb = -0.5;
          voice.lr = (o * 2 + v) * 1.3 + 0.5;
          voice.fb = [1, 8, 3, 9][o];
        }
        rhythm(O, 0, ['xxxxxxx.', 'xxxxx.', 'xxxxxxxxx.', 'xxx.'][o]);
      });
      m.master = 0.5;
      m.reverbMix = 0.55;
    },
  },
  {
    id: 'clave',
    name: 'Clave Machine',
    historical: true,
    kind: 'piece',
    description: 'A groove. The supervisor slaves B, C and D to clock A, so all four orchestras share one pulse. Ensemble A plays a son clave over a soft shaker, ensemble C a conga tumbao, B an A minor bass line and D answering phrases. Voice rests come from rhythm memories, as an operator would set them.',
    build(m) {
      m.name = 'Clave Machine';
      each(m, (O, o) => {
        O.transposeV = CONCERT;
        O.send = 0.15;
        tempo(O, 72); // about 6.4 ticks a second: sixteenths at 96 beats a minute
      });
      const [A, B, C, D] = m.orch;
      // son clave 3-2 on the claves (13) over castanets (15)
      percussion(A, [13, 15, 15, 13, 15, 15, 13, 15, 15, 15, 13, 15, 13, 15, 15, 15],
        [15, 9, 8, 15, 9, 8, 15, 9, 8, 9, 15, 8, 15, 9, 8, 10]);
      // tumbao: bass drum, bongo slaps, open conga tones on the "and" of two and four
      percussion(C, [0, 7, 8, 7, 6, 7, 8, 6, 0, 7, 8, 7, 6, 7, 5, 5],
        [14, 0, 9, 0, 10, 0, 8, 13, 12, 0, 9, 0, 10, 0, 13, 13]);
      A.perc.lr = 3; A.perc.fb = 2; C.perc.lr = 7; C.perc.fb = 3;
      // bass (window 1 starts on G#1): A A . E . . G A ...
      B.setField('v0.win', 1);
      melody(B, 0, [1, 1, 8, 11, 13, 13, 8, 6, 1, 1, 8, 11, 13, 11, 8, 6]);
      rhythm(B, 0, 'x..x..x...x.x...');
      voiceTone(B, 0, { a: REED, b: ORGAN, ratio: 5, timbre: [15, 14] });
      loudness(B, 0, [15, 14, 15, 13], [10, 9, 11]);
      B.voices[0].lr = 5; B.voices[0].fb = 1;
      silent(B, 1);
      silent(A, 0); silent(A, 1); // A is percussion only
      // chords in C's voices: A minor colours, held on the pulse
      for (let v = 0; v < 2; v++) {
        C.setField(`v${v}.win`, 2);
        C.setField(`v${v}.div`, 3);
        voiceTone(C, v, { a: ORGAN, b: FLUTE, ratio: 4, timbre: [12, 15, 13] });
        loudness(C, v, [11, 12, 10], [6, 5]);
        C.voices[v].lr = v ? 8 : 2; C.voices[v].fb = 6;
      }
      melody(C, 0, [9, 9, 7, 7, 5, 5, 4, 4]);
      melody(C, 1, [12, 12, 11, 11, 9, 9, 8, 7]);
      rhythm(C, 0, 'xxx.'); rhythm(C, 1, 'x.xx');
      // answering phrases in D (window 3 starts on E4), resting while A's clave speaks
      for (let v = 0; v < 2; v++) {
        D.setField(`v${v}.win`, 3);
        voiceTone(D, v, { a: GLASS, b: REED, ratio: 7, timbre: [15, 11, 14] });
        loudness(D, v, [13, 15, 12], [9, 11]);
        D.voices[v].lr = v ? 6 : 4; D.voices[v].fb = 4;
      }
      melody(D, 0, [5, 8, 10, 12, 10, 8, 5, 3, 0, 3, 5, 8, 5, 3, 0, 3]);
      rhythm(D, 0, '........x.xx.x..');
      melody(D, 1, [12, 10, 8, 5]); D.setField('v1.div', 1); rhythm(D, 1, '........x.x.x...');
      A.level = 0.95; C.level = 0.9; D.level = 0.7;
      slave(m, 0, 1, 2); // A drives B, C and D
      m.master = 0.85;
      m.reverbMix = 0.2;
    },
  },
  {
    id: 'tempo-canon',
    name: 'Tempo Canon',
    historical: true,
    kind: 'piece',
    description: 'One pentatonic melody in all four orchestras, each at its own speed and register: A at the base tempo, B twice as fast an octave up, C half as fast an octave down, D almost exactly half again as fast (seven clock steps) a fifth up. The voices drift apart and meet again, like a player-piano canon. Rests articulate the phrases.',
    build(m) {
      m.name = 'Tempo Canon';
      // window 3 starts on E4: C D E G E D C A G A C D C A G E
      const tune = [8, 10, 12, 15, 12, 10, 8, 5, 3, 5, 8, 10, 8, 5, 3, 0];
      const breath = 'xxxxxxx.xxxxxxx.';
      each(m, (O, o) => {
        O.transposeV = CONCERT + [0, 1, -1, 7 / 12][o];
        O.send = 0.3;
        tempo(O, [52, 64, 40, 59][o]);
        O.setField('v0.win', 3);
        melody(O, 0, tune);
        rhythm(O, 0, breath);
        voiceTone(O, 0, { a: [FLUTE, GLASS, ORGAN, REED][o], b: SINE, ratio: [7, 9, 5, 6][o], timbre: [15, 13, 14] });
        loudness(O, 0, [14, 15, 13, 15], [8, 9, 7]);
        O.voices[0].lr = [3, 8, 4, 6][o]; O.voices[0].fb = [2, 3, 7, 6][o];
        // second voice: a slow pentatonic bass under A and C only
        O.setField('v1.win', 2);
        melody(O, 1, [0, 9, 7, 4]);
        O.setField('v1.div', 3);
        rhythm(O, 1, o === 0 || o === 2 ? 'xxx.' : '.');
        voiceTone(O, 1, { a: SINE, b: FLUTE, ratio: 4 });
        loudness(O, 1, [11, 12, 10], [4, 3]);
        O.voices[1].transposeV = o === 2 ? 1 : -1;
        O.voices[1].lr = 5; O.voices[1].fb = 8;
      });
      m.orch[1].level = 0.7;
      m.orch[3].level = 0.8;
      m.master = 0.8;
      m.reverbMix = 0.3;
    },
  },
  {
    id: 'shifting-loops',
    name: 'Shifting Loops',
    historical: true,
    kind: 'piece',
    description: 'Four orchestras on one locked pulse play the same eight notes, but their pitch memories recirculate at 16, 15, 14 and 13 steps and their rest memories at 12, 11, 10 and 9. The pattern slides against itself and re-aligns only after thousands of steps; percussion in A keeps the pulse.',
    build(m) {
      m.name = 'Shifting Loops';
      // E minor pentatonic over window 3 (E4): E G A B D E G A ...
      const cell = [0, 3, 5, 7, 10, 12, 15, 12, 10, 7, 5, 3, 0, 7, 12, 5];
      each(m, (O, o) => {
        O.transposeV = CONCERT + [0, -1, 0, -1][o];
        O.send = 0.25;
        tempo(O, 66);
        for (let v = 0; v < 2; v++) {
          O.setField(`v${v}.win`, 3);
          lane(O.lanes[v].pitch, { mem: cell, modulus: 16 - o - v * 4 });
          lane(O.lanes[v].rhythm, { mem: [15, 15, 0, 15, 15, 15, 0, 15, 15, 0, 15, 15], modulus: 12 - o - v * 2 });
          O.setField(`v${v}.rest`, 1);
          O.setField(`v${v}.div`, v);
          voiceTone(O, v, { a: [GLASS, REED, FLUTE, ORGAN][o], b: SINE, ratio: [9, 6, 8, 5][o], timbre: [15, 12, 14, 13] });
          loudness(O, v, [15, 13, 14, 12], [10, 9, 11]);
          O.voices[v].lr = [1, 9, 3, 7][o] + (v ? 0.5 : -0.5);
          O.voices[v].fb = [2, 2, 7, 7][o];
        }
      });
      const A = m.orch[0];
      percussion(A, [0, 13, 10, 13, 0, 13, 11, 13], [13, 9, 10, 8, 12, 9, 11, 8]);
      A.perc.lr = 5; A.perc.fb = 5;
      slave(m, 0, 1, 2);
      m.master = 0.7;
      m.reverbMix = 0.3;
    },
  },
];

for (const p of PIECES) {
  const build = p.build;
  p.build = (m) => { build(m); prime(m); };
}
