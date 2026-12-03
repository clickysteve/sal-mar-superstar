import { SMOOTHER_Q } from './constants.js';

// ---------------------------------------------------------------------------
// EXPERIMENTAL EXTENSIONS (Phase 7). Everything in this file is INVENTED:
// none of it existed on the Sal-Mar Construction. It is attached to a Machine
// only when the user switches Extensions on; with machine.extensions === null
// the engine runs the historical model untouched.
//
//  1. Listening orchestras: an envelope follower on each orchestra's output
//     pushes the NEXT orchestra's mixer voltage, so loud passages in A drive
//     B's mixer through its write windows and make B rewrite its waveshapes.
//  2. Feedback smoother: the summed output, soft-clipped, frequency-modulates
//     every voice's smoother corner (a chaotic, self-excited filter network).
//  3. Resonant smoother: lets the 2-pole smoother's Q go above the historical
//     maximally flat 0.707.
//  4. Direct play: computer keyboard / MIDI notes play the eight voices as a
//     conventional polysynth with oldest-note voice stealing; clocks stop.
//  5. Patch morph: continuous parameters interpolate between two patches.
// ---------------------------------------------------------------------------

export class Extensions {
  constructor(machine) {
    this.m = machine;
    this.addPitch = new Float32Array(8);
    this.addMix = new Float32Array(8);
    this.addFilt = new Float32Array(8);
    this.listen = 0;        // volts of mixer push per unit follower level
    this.feedback = 0;      // octaves of smoother FM from the output
    this.resonance = SMOOTHER_Q;
    this.directPlay = false;
    this.follow = new Float32Array(4);
    this.followCoef = 1 - Math.exp(-1 / (0.05 * machine.sr));
    this.lastMix = 0;
    this.alloc = [];        // direct play: [{note, voice, t}]
    this.t = 0;
    this.saved = null;      // state saved when direct play starts
  }

  setResonance(q) {
    this.resonance = q;
    for (const v of this.m.voices) v.q = q;
  }

  preSample() {
    const fbo = this.feedback * Math.tanh(this.lastMix * 4);
    for (let o = 0; o < 4; o++) {
      const src = this.follow[(o + 3) % 4];
      const push = this.listen * src * 10;
      this.addMix[o * 2] = push;
      this.addMix[o * 2 + 1] = push;
    }
    for (let i = 0; i < 8; i++) this.addFilt[i] = fbo;
  }

  orchOut(o, mono) {
    const a = Math.abs(mono);
    this.follow[o] += (a - this.follow[o]) * this.followCoef;
  }

  postMix(quad) {
    this.lastMix = quad[0] + quad[1] + quad[2] + quad[3];
  }

  // ---- direct play -----------------------------------------------------------
  setDirectPlay(on) {
    if (on === this.directPlay) return;
    const m = this.m;
    if (on) {
      this.saved = m.orch.map((O) => ({
        running: O.clock.running,
        voices: O.voices.map((v) => ({ word: v.word, transposeV: v.transposeV, edo: v.edo, req: v.loud.request })),
      }));
      for (const O of m.orch) {
        O.clock.running = false;
        for (const v of O.voices) {
          v.edo = 12;
          v.transposeV = (12 * Math.log2(22) - 53) / 12; // aligns word 53 with A440 - 16 semitones
          v.loud.request = () => null;
          v.loud.setWord(0, 12);
        }
      }
      this.alloc = [];
    } else if (this.saved) {
      m.orch.forEach((O, o) => {
        O.clock.running = this.saved[o].running;
        O.voices.forEach((v, i) => {
          const s = this.saved[o].voices[i];
          v.word = s.word; v.transposeV = s.transposeV; v.edo = s.edo; v.loud.request = s.req;
        });
      });
      this.saved = null;
    }
    this.directPlay = on;
  }

  noteOn(note, vel) {
    const voices = this.m.voices;
    let slot = this.alloc.find((a) => a.note === note);
    if (!slot) {
      const used = new Set(this.alloc.map((a) => a.voice));
      let vi = -1;
      for (let i = 0; i < 8; i++) if (!used.has(i) && voices[i].loud.value < 0.05) { vi = i; break; }
      if (vi < 0) for (let i = 0; i < 8; i++) if (!used.has(i)) { vi = i; break; }
      if (vi < 0) { const old = this.alloc.shift(); vi = old.voice; }
      slot = { note, voice: vi };
      this.alloc.push(slot);
    }
    const v = voices[slot.voice];
    v.word = Math.max(0, Math.min(127, note - 16));
    const amp = Math.max(1, Math.round(9 + 6 * vel));
    v.loud.setWord(amp, 13);
  }

  noteOff(note) {
    const i = this.alloc.findIndex((a) => a.note === note);
    if (i < 0) return;
    const v = this.m.voices[this.alloc[i].voice];
    v.loud.setWord(0, 9);
    this.alloc.splice(i, 1);
  }

  toJSON() {
    return { listen: this.listen, feedback: this.feedback, resonance: this.resonance, directPlay: this.directPlay };
  }
  fromJSON(j) {
    if (!j) return;
    if (j.listen !== undefined) this.listen = j.listen;
    if (j.feedback !== undefined) this.feedback = j.feedback;
    if (j.resonance !== undefined) this.setResonance(j.resonance);
    if (j.directPlay !== undefined) this.setDirectPlay(j.directPlay);
  }
}

export function enableExtensions(machine, on) {
  if (on && !machine.extensions) machine.extensions = new Extensions(machine);
  if (!on && machine.extensions) {
    machine.extensions.setDirectPlay(false);
    machine.extensions.setResonance(SMOOTHER_Q);
    machine.extensions = null;
  }
  return machine.extensions;
}

// ---- patch morph ---------------------------------------------------------------
// Interpolates the continuous parameters of two patches (t = 0 -> a, 1 -> b).
// Discrete parameters (fields, modes, memories, lanes) are taken from the
// nearer patch. Returns a new patch suitable for machine.applyContinuous().
const lerp = (x, y, t) => x + (y - x) * t;
const VOICE_CONT = ['transposeV', 'ratio', 'perturb', 'fb', 'lr', 'modDepth', 'q'];
const ORCH_CONT = ['transposeV', 'level', 'send'];

export function morphPatches(a, b, t) {
  const out = JSON.parse(JSON.stringify(t < 0.5 ? a : b));
  out.name = `${a.name} / ${b.name} @ ${t.toFixed(2)}`;
  for (const k of ['master', 'reverbMix']) out[k] = lerp(a[k], b[k], t);
  out.orch.forEach((O, o) => {
    const A = a.orch[o], B = b.orch[o];
    for (const k of ORCH_CONT) O[k] = lerp(A[k], B[k], t);
    for (const k of Object.keys(O.subDepth)) O.subDepth[k] = lerp(A.subDepth[k], B.subDepth[k], t);
    O.voices.forEach((v, i) => { for (const k of VOICE_CONT) v[k] = lerp(A.voices[i][k], B.voices[i][k], t); });
  });
  return out;
}

// Apply only the continuous parameters of a patch, leaving sequences running.
export function applyContinuous(machine, patch) {
  machine.master = patch.master;
  machine.reverbMix = patch.reverbMix;
  patch.orch.forEach((oj, o) => {
    const O = machine.orch[o];
    for (const k of ORCH_CONT) O[k] = oj[k];
    Object.assign(O.subDepth, oj.subDepth);
    oj.voices.forEach((vj, i) => { for (const k of VOICE_CONT) O.voices[i][k] = vj[k]; });
  });
}
