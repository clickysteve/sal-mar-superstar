import { N_ORCHESTRAS, N_SPEAKERS } from './constants.js';
import { CentralPRNG, seededRandom } from './rng.js';
import { Orchestra } from './orchestra.js';
import { SPEAKER_PAN } from './spatial.js';
import { Spring } from './reverb.js';
import { nextStateN, RIGHT, HOLD } from './fsr.js';
import { splitter } from './filters.js';
import { enableExtensions } from './extensions.js';

// Slaving pairs held by the supervisor (Fig. 2: only lower -> higher). AUTHENTIC rule.
export const SLAVE_PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

export const PATCH_VERSION = 1;

// Supervisor control unit (p.13). Logic RECONSTRUCTED: an 8-bit feedback
// shift register clocked by clock A through a divider; its low six bits are
// the slaving matrix when the supervisor is in AUTO.
export class Supervisor {
  constructor() {
    this.state = 0b00010011;
    this.taps = 0b10001110;
    this.mode = RIGHT;
    this.loadWord = 0b00010011;
    this.div = 16;
    this.count = 0;
    this.auto = false;
    this.manual = [0, 0, 0, 0, 0, 0];
    this.ticks = 0;
  }
  tick() {
    this.count++;
    if (this.count < this.div) return false;
    this.count = 0;
    this.state = nextStateN(this.state, this.taps, this.mode, this.loadWord, 8);
    if (this.state === 0 && this.mode !== HOLD) this.state = this.loadWord;
    this.ticks++;
    return true;
  }
  slaved(i) {
    return this.auto ? (this.state >> i) & 1 : this.manual[i];
  }
}

export class Machine {
  constructor(sr = 48000, seed = 1969) {
    this.sr = sr;
    this.seed = seed;
    this.reset(seed);
  }

  reset(seed = this.seed) {
    const sr = this.sr;
    this.seed = seed;
    this.central = new CentralPRNG(0x5a1a3 ^ (seed * 2654435761));
    this.rand = seededRandom(seed);
    this.orch = [];
    for (let o = 0; o < N_ORCHESTRAS; o++) this.orch.push(new Orchestra(sr, o, this.central, this.rand, o * 2));
    this.voices = this.orch.flatMap((o) => o.voices);
    this.supervisor = new Supervisor();
    this.outMode = 'quad';             // 'quad' (studio) or 'concert' (24 speakers)
    this.master = 0.5;
    this.reverbMix = 0.3;
    this.springs = [new Spring(sr, 0.0371), new Spring(sr, 0.0443)];
    this.springs[1].apA = -0.58;
    this.prevOut = new Float32Array(8);
    const dn = Math.floor(sr * 0.007) + 1;
    this.rearDelay = [new Float32Array(dn), new Float32Array(dn)];
    this.rearW = 0;
    this.rearLP = [0, 0];
    this.rearCoef = 1 - Math.exp((-2 * Math.PI * 3200) / sr);
    this.dc = [0, 0, 0, 0];
    this.quad = new Float32Array(4);
    this.ticked = [false, false, false, false];
    this.meters = { L: 0, R: 0, quad: new Float32Array(4), clip: 0 };
    this.concertGains = this.orch.map(() => ({ fl: 0, fr: 0, rl: 0, rr: 0 }));
    this.blockCount = 0;
    this.time = 0;
    this.extensions = null; // set by extensions.js; null = historical mode
    this.name = 'untitled';
  }

  // ---- control API ---------------------------------------------------------
  noteOn(o, note, vel = 1) {
    if (this.extensions && this.extensions.directPlay) this.extensions.noteOn(note, vel);
    else this.orch[o].noteOn(note, vel);
  }
  noteOff(o, note) {
    if (this.extensions && this.extensions.directPlay) this.extensions.noteOff(note);
    else this.orch[o].noteOff();
  }

  // Generic setter by dotted path, e.g. "orch.0.voices.1.mode" or "master".
  set(path, value) {
    const parts = path.split('.');
    let obj = this;
    for (let i = 0; i < parts.length - 1; i++) {
      obj = obj[parts[i]];
      if (obj === undefined || obj === null) return false;
    }
    const k = parts[parts.length - 1];
    if (!(k in obj)) return false;
    obj[k] = value;
    // side effects for derived state
    if (/^orch\.\d+\.voices\.\d+$/.test(parts.slice(0, -1).join('.')) && k === 'idealDac') {
      obj.dirtyA = obj.dirtyB = true;
    }
    if (/clock$/.test(parts.slice(0, -1).join('.')) && k === 'tempoMacro') obj.updateRate();
    return true;
  }

  get(path) {
    let obj = this;
    for (const p of path.split('.')) { if (obj == null) return undefined; obj = obj[p]; }
    return obj;
  }

  // ---- audio -----------------------------------------------------------------
  process(outL, outR, n = outL.length) {
    const orch = this.orch, voices = this.voices, sup = this.supervisor;
    const prev = this.prevOut;
    const ext = this.extensions;
    const quad = this.quad;
    let peakL = 0, peakR = 0;
    const qm = this.meters.quad;
    for (let i = 0; i < n; i++) {
      if ((this.blockCount++ & 15) === 0) this.updateSpatial();
      // --- clocks, in hierarchy order so masters precede slaves
      const ticked = this.ticked;
      ticked[0] = ticked[1] = ticked[2] = ticked[3] = false;
      for (let o = 0; o < 4; o++) {
        const O = orch[o];
        let sync = !!O.pendingSync;
        O.pendingSync = false;
        for (let p = 0; p < 6; p++) {
          const pair = SLAVE_PAIRS[p];
          if (pair[1] === o && ticked[pair[0]] && sup.slaved(p)) sync = true;
        }
        if (O.clock.advance(sync)) { ticked[o] = true; O.onTick(); }
      }
      if (ticked[0] && sup.tick()) this.supTicked = true;

      if (ext) ext.preSample();
      // --- voices
      quad[0] = quad[1] = quad[2] = quad[3] = 0;
      let send = 0;
      for (let o = 0; o < 4; o++) {
        const O = orch[o];
        const sub = O.clock.sub - 0.5;
        const d = O.subDepth;
        const gateOff = O.keyGate && !O.gate;
        const vel = (1 - O.velocity) * 4;
        let mono = 0;
        for (let v = 0; v < 2; v++) {
          const voice = O.voices[v];
          const vi = o * 2 + v;
          const modIn = voice.modSrc >= 0 ? prev[voice.modSrc] : 0;
          let y = ext ? voice.process(
            modIn,
            O.transposeV + O.keyTransV + sub * d.pitch + ext.addPitch[vi],
            sub * d.loud - vel,
            sub * d.mix + ext.addMix[vi],
            sub * d.filt + ext.addFilt[vi],
            (O.vstate[v].resting && !ext.directPlay) || gateOff || O.mute,
          ) : voice.process(
            modIn,
            O.transposeV + O.keyTransV + sub * d.pitch,
            sub * d.loud - vel,
            sub * d.mix,
            sub * d.filt,
            O.vstate[v].resting || gateOff || O.mute,
          );
          prev[vi] = voice.out;
          y *= O.level;
          if (this.outMode === 'quad') {
            const g = voice.gains;
            quad[0] += y * g[0]; quad[1] += y * g[1]; quad[2] += y * g[2]; quad[3] += y * g[3];
          }
          mono += y;
          send += y * O.send;
        }
        if (O.perc) {
          let p = O.perc.process() * O.level * (O.mute ? 0 : 1);
          if (this.outMode === 'quad') {
            const back = splitter(O.perc.fb), right = splitter(O.perc.lr);
            quad[0] += p * (1 - back) * (1 - right); quad[1] += p * (1 - back) * right;
            quad[2] += p * back * (1 - right); quad[3] += p * back * right;
          }
          mono += p;
          send += p * O.send;
        }
        if (ext) ext.orchOut(o, mono, O);
        if (this.outMode !== 'quad') {
          const cg = this.concertGains[o];
          quad[0] += mono * cg.fl; quad[1] += mono * cg.fr; quad[2] += mono * cg.rl; quad[3] += mono * cg.rr;
        }
      }
      if (ext) ext.postMix(quad);
      for (let c = 0; c < 4; c++) { const a = Math.abs(quad[c]); if (a > qm[c]) qm[c] = a; }

      // --- fold quad to stereo: rear channels slightly delayed and darker (APPROXIMATE)
      const dl = this.rearDelay, w = this.rearW;
      const rl = dl[0][w], rr = dl[1][w];
      dl[0][w] = quad[2]; dl[1][w] = quad[3];
      this.rearW = (w + 1) % dl[0].length;
      this.rearLP[0] += (rl - this.rearLP[0]) * this.rearCoef;
      this.rearLP[1] += (rr - this.rearLP[1]) * this.rearCoef;
      let L = quad[0] + 0.75 * this.rearLP[0];
      let R = quad[1] + 0.75 * this.rearLP[1];

      // --- spring reverb (one per side)
      const wet = this.reverbMix;
      if (wet > 0) {
        L += this.springs[0].process(send * 0.5) * wet;
        R += this.springs[1].process(send * 0.5) * wet;
      }

      // --- master, DC block, soft limit
      L *= this.master; R *= this.master;
      this.dc[0] += (L - this.dc[0]) * 0.0005; L -= this.dc[0];
      this.dc[1] += (R - this.dc[1]) * 0.0005; R -= this.dc[1];
      L = softLimit(L); R = softLimit(R);
      if (!(L === L)) L = 0; // NaN guard
      if (!(R === R)) R = 0;
      outL[i] = L; outR[i] = R;
      const aL = Math.abs(L), aR = Math.abs(R);
      if (aL > peakL) peakL = aL;
      if (aR > peakR) peakR = aR;
    }
    this.meters.L = Math.max(peakL, this.meters.L * 0.9);
    this.meters.R = Math.max(peakR, this.meters.R * 0.9);
    if (peakL > 0.98 || peakR > 0.98) this.meters.clip++;
    this.time += n / this.sr;
  }

  // Spatial gates are smoothed per block of 16 samples (docs/03 §6).
  updateSpatial() {
    for (let o = 0; o < 4; o++) {
      const D = this.orch[o].dist;
      D.smooth(16);
      if (this.outMode === 'quad') continue;
      let fl = 0, fr = 0, rl = 0, rr = 0, sum = 0;
      for (let s = 0; s < N_SPEAKERS; s++) {
        const g = D.levels[s];
        if (g < 1e-4) continue;
        const p = SPEAKER_PAN[s];
        fl += g * p.l * p.front; fr += g * p.r * p.front;
        rl += g * p.l * p.back; rr += g * p.r * p.back;
        sum += g;
      }
      // more lit speakers -> louder, but less than linearly (room summation)
      const norm = sum > 1 ? 1 / Math.sqrt(sum) : 1;
      const cg = this.concertGains[o];
      cg.fl = fl * norm; cg.fr = fr * norm; cg.rl = rl * norm; cg.rr = rr * norm;
    }
  }

  // ---- monitoring ------------------------------------------------------------
  snapshot() {
    const s = {
      t: this.time,
      outMode: this.outMode,
      meters: { L: this.meters.L, R: this.meters.R, quad: Array.from(this.meters.quad), clip: this.meters.clip },
      supervisor: {
        state: this.supervisor.state, auto: this.supervisor.auto, manual: this.supervisor.manual.slice(),
        slaved: SLAVE_PAIRS.map((_, i) => this.supervisor.slaved(i)), ticked: !!this.supTicked,
        div: this.supervisor.div, taps: this.supervisor.taps,
      },
      orch: this.orch.map((O) => ({
        ticked: O.ticked, macroTicked: O.macroTicked,
        clock: { rate: O.clock.rate, word: O.clock.word, addr: O.clock.addr, phase: O.clock.phase, sub: O.clock.sub, mem: Array.from(O.clock.mem), ticks: O.clock.ticks },
        macro: { state: O.macro.state, div: O.macro.div, count: O.macro.count },
        fields: O.fields.map((f) => [f.id, f.get(), O.steer[f.id]]),
        lanes: O.lanes.map((L) => Object.fromEntries(Object.entries(L).map(([k, ln]) => [k, laneSnap(ln)]))),
        tempoLane: laneSnap(O.clock.lane),
        vstate: O.vstate.map((v) => ({ ...v })),
        voices: O.voices.map((v) => ({
          freq: v.freq, word: v.word, edo: v.edo, w: v.wEff, g: v.mixG, gain: v.gain, fc: v.fc, level: v.level,
          loud: v.loud.value, loudTarget: v.loud.target, timbre: v.timbre.value, timbreTarget: v.timbre.target,
          mode: v.mode, source: v.source, writingA: v.wA.active, writingB: v.wB.active, writesA: v.writesA, writesB: v.writesB,
          memA: Array.from(v.memA), memB: Array.from(v.memB), phase: v.phase, gains: Array.from(v.gains),
          modSrc: v.modSrc, modDest: v.modDest, modDepth: v.modDepth, fb: v.fb, lr: v.lr, out: v.post, K: v.K, toleranceOn: v.toleranceOn,
        })),
        perc: O.perc ? {
          enabled: O.perc.enabled, lastHit: O.perc.lastHit, level: O.perc.level,
          active: O.perc.inst.map((x) => (x.active ? 1 : 0)), modulus: O.perc.modulus,
          instMem: Array.from(O.perc.instLane.mem), intMem: Array.from(O.perc.intLane.mem), addr: O.perc.instLane.lastAddr ?? 0,
        } : null,
        dist: { bits: Array.from(O.dist.bits), levels: Array.from(O.dist.levels), matrix: O.dist.matrix.map((r) => r.slice()) },
        envSync: O.envSync, keyTransV: O.keyTransV, transposeV: O.transposeV, mute: O.mute, level: O.level,
      })),
    };
    for (const O of this.orch) { O.ticked = false; O.macroTicked = false; }
    this.supTicked = false;
    this.meters.quad.fill(0);
    return s;
  }

  // ---- patches ---------------------------------------------------------------
  toJSON() {
    return {
      format: 'salmar-patch', version: PATCH_VERSION, name: this.name, seed: this.seed,
      outMode: this.outMode, master: this.master, reverbMix: this.reverbMix,
      supervisor: {
        state: this.supervisor.state, taps: this.supervisor.taps, mode: this.supervisor.mode,
        div: this.supervisor.div, auto: this.supervisor.auto, manual: this.supervisor.manual.slice(),
      },
      orch: this.orch.map((O) => O.toJSON()),
      extensions: this.extensions ? this.extensions.toJSON() : null,
    };
  }

  // Load a (possibly partial) patch. With reset, the machine is rebuilt from
  // the patch's seed first, so that loading is deterministic.
  load(patch, { reset = true } = {}) {
    if (!patch || patch.format !== 'salmar-patch') throw new Error('not a Sal-Mar patch');
    if (patch.version > PATCH_VERSION) throw new Error(`patch version ${patch.version} is newer than supported (${PATCH_VERSION})`);
    if (reset) this.reset(patch.seed ?? this.seed);
    for (const k of ['name', 'outMode', 'master', 'reverbMix']) if (patch[k] !== undefined) this[k] = patch[k];
    if (patch.supervisor) {
      const s = patch.supervisor;
      for (const k of ['state', 'taps', 'mode', 'div', 'auto']) if (s[k] !== undefined) this.supervisor[k] = s[k];
      if (s.manual) this.supervisor.manual = s.manual.slice(0, 6);
    }
    if (patch.orch) patch.orch.forEach((oj, o) => this.orch[o].fromJSON(oj));
    if (patch.extensions) enableExtensions(this, true).fromJSON(patch.extensions);
    return this;
  }
}

function laneSnap(ln) {
  return {
    out: ln.out, addr: ln.lastAddr ?? 0, state: ln.gen.state, rejected: ln.rejected, live: ln.live, modulus: ln.modulus,
    taps: ln.gen.taps, mode: ln.gen.mode, mem: Array.from(ln.mem), windowOn: ln.windowOn, lo: ln.lo, hi: ln.hi,
  };
}

function softLimit(x) {
  const a = Math.abs(x);
  if (a <= 0.8) return x;
  const s = x < 0 ? -1 : 1;
  return s * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
}
