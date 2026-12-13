import { WAVE_SAMPLES, PERC_ORCHESTRAS } from './constants.js';
import { Lane, nextStateN, RIGHT, LEFT, HOLD } from './fsr.js';
import { Voice } from './voice.js';
import { Percussion } from './percussion.js';
import { Distribution } from './spatial.js';
import { DAC_TABLE } from './wavetable.js';
import { clockWordToHz } from './tuning.js';

// ---------------------------------------------------------------------------
// Duration clock = sub-audio waveshape generator (thesis p.15, Fig. 4).
// A voice-like oscillator scaled to sub-audio rates. Its counter steps are the
// duration-clock ticks; the 32-step memory it scans is the sub-audio waveshape
// that drives crescendi, glissandi, timbre and filter (p.17). AUTHENTIC
// structure; rate law and range RECONSTRUCTED (see docs/03 §5.5).
// ---------------------------------------------------------------------------
export class Clock {
  constructor(sr, central) {
    this.sr = sr;
    this.phase = 0;          // counter position in steps (0..32)
    this.tempoMacro = 4;     // 3 MSBs of the duration word
    this.lane = new Lane({ taps: 0b0011, mode: HOLD, loadWord: 0b0110, modulus: 16 });
    this.word = 70;
    this.rate = clockWordToHz(this.word);
    this.mem = new Uint8Array(WAVE_SAMPLES);
    for (let i = 0; i < WAVE_SAMPLES; i++) this.mem[i] = central.nibble();
    this.addr = 0;
    this.sub = 0.5;          // smoothed sub-audio waveshape, 0..1
    this.glide = 0.3;        // sub-audio smoother time constant, fraction of a tick
    this.ticks = 0;
    this.running = true;
    this.updateRate();
  }
  updateRate() {
    this.word = ((this.tempoMacro & 7) << 4) | (this.lane.out & 15);
    this.rate = clockWordToHz(this.word);
  }
  // Returns true if a tick (counter step) occurred in this sample.
  advance(sync) {
    let tick = false;
    if (sync) { this.phase = 0; tick = true; }
    else if (this.running) {
      const prev = this.phase;
      this.phase += this.rate / this.sr;
      if (Math.floor(this.phase) !== Math.floor(prev)) tick = true;
      if (this.phase >= WAVE_SAMPLES) this.phase -= WAVE_SAMPLES;
    }
    if (tick) {
      this.addr = Math.floor(this.phase) % WAVE_SAMPLES;
      this.ticks++;
      this.lane.advance();
      this.updateRate();
    }
    if (tick || this.coef === undefined || this.glide !== this.lastGlide) {
      const tau = Math.max(0.002, this.glide / this.rate);
      this.coef = 1 - Math.exp(-1 / (tau * this.sr));
      this.lastGlide = this.glide;
    }
    this.sub += (DAC_TABLE[this.mem[this.addr]] - this.sub) * this.coef;
    return tick;
  }
}

// ---------------------------------------------------------------------------
// Macro generator: two cascaded 4-bit generators (8 bits) clocked by the
// orchestra clock through a programmable-modulus divider. RECONSTRUCTED.
// ---------------------------------------------------------------------------
export class MacroGenerator {
  constructor() {
    this.state = 0b10110001;
    this.taps = 0b10111000;
    this.mode = RIGHT;
    this.loadWord = 0b10110001;
    this.div = 8;
    this.count = 0;
    this.ticks = 0;
  }
  tick() {
    this.count++;
    if (this.count < this.div) return false;
    this.count = 0;
    this.state = nextStateN(this.state, this.taps, this.mode, this.loadWord, 8);
    if (this.state === 0 && this.mode !== HOLD) this.state = this.loadWord; // lock-up guard, see docs/05
    this.ticks++;
    return true;
  }
}

const rot8 = (w, r) => ((w >>> r) | (w << (8 - r))) & 0xff;

// Voice lanes: pitch (micro LSBs), rhythm (rests), loudness PLF amplitude/rate,
// timbre PLF amplitude/rate.
function makeVoiceLanes(o, v) {
  const s = o * 2 + v;
  return {
    pitch: new Lane({ taps: [0b0011, 0b1001, 0b0101, 0b0111][(s + v) % 4], mode: v ? LEFT : RIGHT, loadWord: 1 + ((s * 5) % 15), modulus: 16 }),
    rhythm: new Lane({ taps: 0b0110, mode: RIGHT, loadWord: 1 + ((s * 3) % 15), modulus: 16 }),
    loudA: new Lane({ taps: 0b1001, mode: RIGHT, loadWord: 1 + ((s * 7 + 3) % 15), modulus: 16, windowOn: true, lo: 8, hi: 15 }),
    loudR: new Lane({ taps: 0b0011, mode: LEFT, loadWord: 1 + ((s * 11 + 5) % 15), modulus: 16, windowOn: true, lo: 6, hi: 13 }),
    timbA: new Lane({ taps: 0b0101, mode: RIGHT, loadWord: 1 + ((s * 13 + 2) % 15), modulus: 16 }),
    timbR: new Lane({ taps: 0b1001, mode: LEFT, loadWord: 1 + ((s * 5 + 9) % 15), modulus: 16, windowOn: true, lo: 0, hi: 9 }),
  };
}

export const LANE_NAMES = ['pitch', 'rhythm', 'loudA', 'loudR', 'timbA', 'timbR'];

// ---------------------------------------------------------------------------
export class Orchestra {
  constructor(sr, index, central, rand, voiceBase) {
    this.sr = sr;
    this.index = index;
    this.name = 'ABCD'[index];
    this.clock = new Clock(sr, central);
    this.macro = new MacroGenerator();
    this.voices = [0, 1].map((v) => new Voice(sr, central, voiceBase + v, rand));
    this.lanes = [0, 1].map((v) => makeVoiceLanes(index, v));
    this.vstate = [0, 1].map((v) => ({ win: 3, rest: 0, div: 1, count: 0, resting: false }));
    this.perc = PERC_ORCHESTRAS.includes(index) ? new Percussion(sr) : null;
    this.dist = new Distribution(sr);
    this.dist.bits.fill(0);
    this.dist.bits[(index * 6) % 24] = 1;
    this.transposeV = 0;      // orchestra transposition (volts)
    this.keyTransV = 0;       // keyboard/MIDI macro input
    this.velocity = 1;
    this.gate = true;
    this.keyGate = false;     // when true, the orchestra sounds only while a key is held
    this.envSync = false;     // INVENTED convenience: ticks re-articulate the loudness PLF
    this.subDepth = { pitch: 0, loud: 0, mix: 0, filt: 0 };
    this.level = 1;
    this.send = 0.25;         // spring reverb send (thesis p.60: programmable amounts)
    this.mute = false;
    this.ticked = false;      // for UI flashes
    this.macroTicked = false;
    this.events = 0;
    for (let v = 0; v < 2; v++) this.wirePLF(v);
    this.fields = this.buildFields();
    this.steer = {};
    for (const f of this.fields) this.steer[f.id] = 'M';
  }

  wirePLF(v) {
    const voice = this.voices[v], L = this.lanes[v], o = this;
    let phase = 0; // for envSync: 0 = attack issued, 1 = decay issued, 2 = hold
    voice.loud.request = () => {
      if (o.envSync) {
        if (phase === 0) { phase = 1; return [0, Math.max(0, L.loudR.out - 3)]; }
        return null;
      }
      return [L.loudA.advance(), L.loudR.advance()];
    };
    voice.loud.articulate = () => {
      phase = 0;
      voice.loud.setWord(L.loudA.advance(), L.loudR.advance());
    };
    voice.timbre.request = () => [L.timbA.advance(), L.timbR.advance()];
  }

  // Panel fields: each is a group of lit switches with a MANUAL/AUTO steering
  // selector (pp.12, 84-85). Layout RECONSTRUCTED.
  buildFields() {
    const F = [];
    const o = this;
    const add = (id, label, bits, get, set) => F.push({ id, label, bits, get, set });
    add('tempo', 'tempo window', 3, () => o.clock.tempoMacro, (x) => { o.clock.tempoMacro = x; o.clock.updateRate(); });
    add('tempo.taps', 'tempo feedback', 4, () => o.clock.lane.gen.taps, (x) => setTaps(o.clock.lane, x));
    add('tempo.mode', 'tempo shift', 2, () => o.clock.lane.gen.mode, (x) => { o.clock.lane.gen.mode = x; });
    add('macro.div', 'macro rate', 4, () => o.macro.div & 15, (x) => { o.macro.div = x || 16; });
    for (let v = 0; v < 2; v++) {
      const L = o.lanes[v], st = o.vstate[v], voice = o.voices[v], p = `v${v}.`;
      add(p + 'win', `V${v + 1} pitch window`, 3, () => st.win, (x) => { st.win = x; });
      add(p + 'pitch.taps', `V${v + 1} pitch feedback`, 4, () => L.pitch.gen.taps, (x) => setTaps(L.pitch, x));
      add(p + 'pitch.mode', `V${v + 1} pitch shift`, 2, () => L.pitch.gen.mode, (x) => { L.pitch.gen.mode = x; });
      add(p + 'pitch.mod', `V${v + 1} pitch loop length`, 4, () => L.pitch.modulus & 15, (x) => { L.pitch.modulus = x || 16; });
      add(p + 'rest', `V${v + 1} rests`, 4, () => st.rest, (x) => { st.rest = x; });
      add(p + 'div', `V${v + 1} clock divide`, 2, () => st.div - 1, (x) => { st.div = x + 1; });
      add(p + 'wmode', `V${v + 1} write mode C1C2`, 2, () => voice.mode, (x) => { voice.mode = x; });
      add(p + 'timb.taps', `V${v + 1} timbre feedback`, 4, () => L.timbA.gen.taps, (x) => setTaps(L.timbA, x));
      add(p + 'loud.taps', `V${v + 1} loudness feedback`, 4, () => L.loudA.gen.taps, (x) => setTaps(L.loudA, x));
    }
    if (o.perc) {
      add('perc.mod', 'percussion pattern length', 4, () => o.perc.modulus & 15, (x) => { o.perc.modulus = x || 16; });
      add('perc.taps', 'percussion feedback', 4, () => o.perc.instLane.gen.taps, (x) => setTaps(o.perc.instLane, x));
    }
    add('dist.div', 'spatial rate', 4, () => (o.dist.div - 1) & 15, (x) => { o.dist.div = x + 1; });
    F.forEach((f, i) => { f.rot = (i * 3 + o.index) % 8; f.mask = (1 << f.bits) - 1; });
    return F;
  }

  field(id) { return this.fields.find((f) => f.id === id); }
  setField(id, value) { const f = this.field(id); if (f) f.set(value & f.mask); }
  setSteer(id, s) { if (id in this.steer) this.steer[id] = s === 'A' ? 'A' : 'M'; }

  // Macro tick: every AUTO field is loaded from its rotation of the macro word.
  applyMacro() {
    const w = this.macro.state;
    for (const f of this.fields) if (this.steer[f.id] === 'A') f.set(rot8(w, f.rot) & f.mask);
  }

  // Duration-clock tick: the micro layer advances.
  onTick() {
    this.ticked = true;
    this.events++;
    if (this.macro.tick()) { this.applyMacro(); this.macroTicked = true; }
    for (let v = 0; v < 2; v++) {
      const st = this.vstate[v];
      st.count++;
      if (st.count < st.div) continue;
      st.count = 0;
      const L = this.lanes[v], voice = this.voices[v];
      const r = L.rhythm.advance();
      st.resting = r < st.rest;
      if (st.resting) continue;
      const micro = L.pitch.advance();
      voice.word = ((st.win & 7) << 4) | (micro & 15);
      if (this.envSync) voice.loud.articulate();
    }
    if (this.perc) this.perc.step();
    this.dist.tick();
  }

  // Key input (macro layer): transposition + phrase restart.
  noteOn(note, vel) {
    this.keyTransV = (note - 60) / 12;
    this.velocity = vel;
    this.gate = true;
    this.pendingSync = true;
  }
  noteOff() {
    if (this.keyGate) this.gate = false;
  }

  toJSON() {
    const fields = {};
    for (const f of this.fields) fields[f.id] = { v: f.get(), s: this.steer[f.id] };
    return {
      fields,
      clock: { mem: Array.from(this.clock.mem), glide: this.clock.glide, lane: this.clock.lane.toJSON(), running: this.clock.running },
      macro: { state: this.macro.state, taps: this.macro.taps, mode: this.macro.mode, loadWord: this.macro.loadWord },
      lanes: this.lanes.map((L) => Object.fromEntries(LANE_NAMES.map((n) => [n, L[n].toJSON()]))),
      voices: this.voices.map((v) => ({
        word: v.word, edo: v.edo, transposeV: v.transposeV, source: v.source, ratio: v.ratio, perturb: v.perturb,
        fb: v.fb, lr: v.lr, modSrc: v.modSrc, modDest: v.modDest, modDepth: v.modDepth,
        memA: Array.from(v.memA), memB: Array.from(v.memB), q: v.q, idealDac: v.idealDac, toleranceOn: v.toleranceOn,
      })),
      perc: this.perc ? {
        enabled: this.perc.enabled, fb: this.perc.fb, lr: this.perc.lr,
        inst: this.perc.instLane.toJSON(), int: this.perc.intLane.toJSON(),
      } : null,
      dist: this.dist.toJSON(),
      transposeV: this.transposeV, envSync: this.envSync, keyGate: this.keyGate,
      subDepth: { ...this.subDepth }, level: this.level, send: this.send, mute: this.mute,
    };
  }

  fromJSON(j) {
    if (!j) return;
    if (j.clock) {
      if (j.clock.mem) for (let i = 0; i < WAVE_SAMPLES; i++) this.clock.mem[i] = j.clock.mem[i] & 15;
      if (j.clock.glide !== undefined) this.clock.glide = j.clock.glide;
      if (j.clock.lane) this.clock.lane.fromJSON(j.clock.lane);
      if (j.clock.running !== undefined) this.clock.running = j.clock.running;
      this.clock.updateRate();
    }
    if (j.macro) Object.assign(this.macro, j.macro);
    if (j.lanes) j.lanes.forEach((lj, v) => { if (lj) for (const n of LANE_NAMES) if (lj[n]) this.lanes[v][n].fromJSON(lj[n]); });
    if (j.voices) j.voices.forEach((vj, v) => {
      if (!vj) return;
      const voice = this.voices[v];
      for (const k of ['word', 'edo', 'transposeV', 'source', 'ratio', 'perturb', 'fb', 'lr', 'modSrc', 'modDest', 'modDepth', 'q', 'idealDac', 'toleranceOn']) {
        if (vj[k] !== undefined) voice[k] = vj[k];
      }
      if (vj.memA) voice.setMemory('A', vj.memA);
      if (vj.memB) voice.setMemory('B', vj.memB);
    });
    if (j.perc && this.perc) {
      const p = this.perc;
      if (j.perc.enabled !== undefined) p.enabled = j.perc.enabled;
      if (j.perc.fb !== undefined) p.fb = j.perc.fb;
      if (j.perc.lr !== undefined) p.lr = j.perc.lr;
      if (j.perc.inst) p.instLane.fromJSON(j.perc.inst);
      if (j.perc.int) p.intLane.fromJSON(j.perc.int);
    }
    if (j.dist) this.dist.fromJSON(j.dist);
    for (const k of ['transposeV', 'envSync', 'keyGate', 'level', 'send', 'mute']) if (j[k] !== undefined) this[k] = j[k];
    if (j.subDepth) Object.assign(this.subDepth, j.subDepth);
    // fields last: they override lane/clock settings they cover
    if (j.fields) for (const id in j.fields) {
      const e = j.fields[id];
      if (e.v !== undefined) this.setField(id, e.v);
      if (e.s) this.setSteer(id, e.s);
    }
  }
}

function setTaps(lane, x) {
  lane.gen.taps = x & 15;
  // An all-zero XOR register never leaves zero; reprogramming strobes the
  // parallel load in that case (lock-up guard). RECONSTRUCTED.
  if (lane.gen.state === 0) lane.gen.load();
}
