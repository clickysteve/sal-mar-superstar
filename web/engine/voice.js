import { WAVE_SAMPLES, SMOOTHER_RATIO, SMOOTHER_Q, SQUELCH_V, ATTEN_RANGE_DB, PITCH_ACCURACY } from './constants.js';
import { PLF } from './plf.js';
import { SVF, splitter } from './filters.js';
import { DAC_TABLE, IDEAL_DAC, TABLE_SIZE, TableSet, readTable, harmonicLimit, VOWEL_ROM } from './wavetable.js';
import { voltsToHz } from './tuning.js';

// Write-control states C1C2 (thesis pp.35-37). AUTHENTIC.
export const MODE_WINDOW = 0;   // 00: write a memory only while the mixer fully attenuates it
export const MODE_INHIBIT = 1;  // 01: no writes (AM use)
export const MODE_NOISE = 2;    // 10: A window-controlled, B write-through (pitched noise)
export const MODE_BOTH = 3;     // 11: both write-through with identical data
export const MODE_NAMES = ['00 WINDOW', '01 INHIBIT', '10 WRITE-THRU B', '11 WRITE BOTH'];

// Modulation destinations for analogue inter-voice coupling (p.15). AUTHENTIC list.
export const DEST_NONE = 0, DEST_PITCH = 1, DEST_MIXER = 2, DEST_AMP = 3, DEST_FILTER = 4;
export const DEST_NAMES = ['none', 'pitch', 'timbre (mixer)', 'amplitude', 'smoother'];

const LOG2_10_OVER_20 = Math.log2(10) / 20;

// One voice module (Fig. 3).
export class Voice {
  constructor(sr, central, index, rand) {
    this.sr = sr;
    this.central = central;
    this.index = index;
    this.memA = new Uint8Array(WAVE_SAMPLES);
    this.memB = new Uint8Array(WAVE_SAMPLES);
    this.tabA = new Float32Array(TABLE_SIZE);
    this.tabB = new Float32Array(TABLE_SIZE);
    this.setA = new TableSet();
    this.setB = new TableSet();
    this.romSet = new TableSet();
    this.dirtyA = true;
    this.dirtyB = true;
    this.K = 0;
    this.phase = 0;           // counter position, 0..32
    this.mode = MODE_WINDOW;
    this.source = 0;          // 0 = central PRNG, 1..5 = vowel ROM (a e i o u)
    this.word = 64;           // 7-bit pitch word
    this.edo = 12;
    this.transposeV = 0;
    this.tolerance = rand ? 1 + (rand() * 2 - 1) * PITCH_ACCURACY : 1;
    this.toleranceOn = true;
    this.idealDac = false;    // modern switch: ideal binary DAC weights
    this.ratio = SMOOTHER_RATIO;
    this.perturb = 0;         // smoother perturbation, octaves
    this.q = SMOOTHER_Q;      // extension may raise this
    this.loud = new PLF(sr, true);
    this.timbre = new PLF(sr, false);
    this.fb = 5;              // locator front/back volts (0 = front)
    this.lr = 5;              // locator left/right volts (0 = left)
    this.modSrc = -1;
    this.modDest = DEST_NONE;
    this.modDepth = 0;        // volts (pitch: octaves)
    this.svf = new SVF();
    this.wA = { active: false, steps: 0, start: 0 };
    this.wB = { active: false, steps: 0, start: 0 };
    this.wt = 0;              // write-through data nibble
    this.out = 0;             // smoothed, pre-attenuator ("waveshape" used for coupling)
    this.post = 0;
    this.gains = new Float32Array(4); // FL FR RL RR
    // monitoring
    this.freq = 0; this.wEff = 0; this.mixG = 0; this.gain = 0; this.fc = 0; this.level = 0;
    this.writesA = 0; this.writesB = 0;
    this.lastSmooth = 0;
    this.restG = 1;           // rests gate the attenuator through a short RC (4 ms) to avoid clicks
    this.restCoef = 1 - Math.exp(-1 / (0.004 * sr));
    for (let i = 0; i < WAVE_SAMPLES; i++) {
      this.memA[i] = central.nibble();
      this.memB[i] = central.nibble();
    }
  }

  dac() { return this.idealDac ? IDEAL_DAC_TABLE : DAC_TABLE; }

  setMemory(which, data) {
    const m = which === 'A' ? this.memA : this.memB;
    for (let i = 0; i < WAVE_SAMPLES; i++) m[i] = data[i] & 15;
    if (which === 'A') this.dirtyA = true; else this.dirtyB = true;
  }

  dataNibble(addr) {
    return this.source === 0 ? this.central.nibble() : VOWEL_ROM[this.source - 1][addr & 31];
  }

  // Commit a finished write window: the addresses scanned while writing hold
  // the data present at each step. Done lazily because the memory is inaudible
  // while being written (statistically identical to per-step writes).
  commit(w, mem, also) {
    const n = Math.min(w.steps, WAVE_SAMPLES);
    for (let i = 0; i < n; i++) {
      const a = (w.start + i) % WAVE_SAMPLES;
      const d = this.dataNibble(a);
      mem[a] = d;
      if (also) also[a] = d;
    }
    w.active = false;
    w.steps = 0;
    return n > 0;
  }

  rebuild(K) {
    const dac = this.dac();
    if (dac !== this._dac) { this._dac = dac; this.dirtyA = this.dirtyB = true; this.romSet.invalidate(); }
    if (this.dirtyA) { this.setA.invalidate(); this.dirtyA = false; }
    if (this.dirtyB) { this.setB.invalidate(); this.dirtyB = false; }
    this.tabA = this.setA.get(this.memA, K, dac);
    this.tabB = this.setB.get(this.memB, K, dac);
    this.K = K;
  }

  // One sample. ext*: modulation from the orchestra's sub-audio waveshape.
  // modIn: coupling source signal (another voice's pre-attenuator output).
  process(modIn, extTransV, extLoudV, extMixV, extFiltOct, rest) {
    const sr = this.sr;
    const modV = this.modSrc >= 0 ? modIn * 2 * this.modDepth : 0;
    const dest = this.modDest;

    // --- Frequency synthesis (pitch control -> exponential converter -> relaxation osc)
    const baseV = this.word / this.edo + this.transposeV + extTransV;
    const fmV = dest === DEST_PITCH ? modV : 0;
    const tol = this.toleranceOn ? this.tolerance : 1;
    const pv = baseV + fmV;
    if (pv !== this._pv) { this._pv = pv; this._f = voltsToHz(pv); }
    const f = this._f * tol;
    this.freq = f;

    // harmonic budget from the highest pitch FM can reach (recomputed on change only)
    const vmax = baseV + (dest === DEST_PITCH ? Math.abs(this.modDepth) : 0);
    if (vmax !== this._vmax) { this._vmax = vmax; this._K = harmonicLimit(voltsToHz(vmax), sr); }
    const K = this._K;

    // --- Mixer control voltage (timbre PLF + couplings)
    const w = this.timbre.tick() + extMixV + (dest === DEST_MIXER ? modV : 0);
    this.wEff = w;
    const g = splitter(w);
    this.mixG = g;

    // --- Counter
    const prev = this.phase;
    let ph = prev + (WAVE_SAMPLES * f) / sr;
    let steps = Math.floor(ph) - Math.floor(prev);
    while (ph >= WAVE_SAMPLES) ph -= WAVE_SAMPLES;
    if (steps < 0) steps += WAVE_SAMPLES;
    this.phase = ph;
    const addr = Math.floor(ph);

    // --- Write control (window detector + C1C2)
    const mode = this.mode;
    const writeA = (mode === MODE_WINDOW || mode === MODE_NOISE) ? w < 1 : mode === MODE_BOTH;
    const writeB = mode === MODE_WINDOW ? w > 9 : (mode === MODE_NOISE || mode === MODE_BOTH);
    const throughB = mode === MODE_NOISE || mode === MODE_BOTH;
    const throughA = mode === MODE_BOTH;

    if (writeA) { if (!this.wA.active) { this.wA.active = true; this.wA.start = addr; this.wA.steps = 0; } this.wA.steps += steps; }
    else if (this.wA.active) { if (this.commit(this.wA, this.memA, null)) { this.dirtyA = true; this.writesA++; } }
    if (writeB) { if (!this.wB.active) { this.wB.active = true; this.wB.start = addr; this.wB.steps = 0; } this.wB.steps += steps; }
    else if (this.wB.active) { if (this.commit(this.wB, this.memB, null)) { this.dirtyB = true; this.writesB++; } }
    // leaving mode 11 leaves both memories holding the same waveshape (p.41)
    if (!throughA && this.prevThroughA) { this.memA.set(this.memB); this.dirtyA = true; }
    this.prevThroughA = throughA;

    if (this.dirtyA || this.dirtyB || K !== this.K) {
      // rebuild only memories that are audible; written ones are silent anyway
      this.rebuild(K);
    }

    // --- Read memories, DAC
    const p = ph / WAVE_SAMPLES;
    let sA, sB;
    if (throughB) {
      if (this.source === 0) {
        if (steps > 0) this.wt = this.central.nibble();
        sB = this.dac()[this.wt] - 0.5;
      } else {
        sB = readTable(this.romTable(), p);
      }
    } else {
      sB = readTable(this.tabB, p);
    }
    sA = throughA ? sB : readTable(this.tabA, p);

    // --- Programmable mixer: memory B's DAC is wired phase-inverted (p.41)
    const mixed = g * sA - (1 - g) * sB;

    // --- Programmable smoother: 2-pole maximally flat, corner tracks pitch (Ch. III)
    const fo = this.perturb + extFiltOct + (dest === DEST_FILTER ? modV : 0);
    if (fo !== this._fo) { this._fo = fo; this._fm = Math.pow(2, fo); }
    let fc = this.ratio * f * this._fm;
    const fcMax = 0.45 * sr;
    if (fc > fcMax) fc = fcMax; else if (fc < 5) fc = 5;
    if (fc !== this.fc) { this.fc = fc; this._g = Math.tan((Math.PI * fc) / sr); }
    const gg = this._g;
    // OTA input non-linearity is not modelled: the thesis gives no data for it,
    // and a memoryless saturator here would re-introduce aliasing (measured at
    // about -35 dB for a 3 kHz square) into an otherwise band-limited path.
    const y = this.svf.lp(mixed, gg, 1 / this.q);
    this.out = y;

    // --- Attenuator: 0..10 V -> 50 dB exponential, squelch (pp.53-61)
    let L = this.loud.tick() + extLoudV + (dest === DEST_AMP ? modV : 0);
    let gain;
    if (L < SQUELCH_V) gain = 0;
    else {
      if (L > 10) L = 10;
      if (L !== this._L) { this._L = L; this._gain = Math.pow(2, (L * (ATTEN_RANGE_DB / 10) - ATTEN_RANGE_DB) * LOG2_10_OVER_20); }
      gain = this._gain;
    }
    this.restG += ((rest ? 0 : 1) - this.restG) * this.restCoef;
    gain *= this.restG;
    this.gain = gain;
    const post = y * gain;
    this.post = post;
    this.level += (Math.abs(post) - this.level) * 0.0005;

    // --- Locator: current split front/back then left/right (linear amplitude)
    const back = splitter(this.fb), right = splitter(this.lr);
    const front = 1 - back, left = 1 - right;
    this.gains[0] = front * left; this.gains[1] = front * right;
    this.gains[2] = back * left; this.gains[3] = back * right;
    return post;
  }

  romTable() {
    const idx = this.source - 1;
    if (this._romIdx !== idx) { this._romIdx = idx; this.romSet.invalidate(); }
    return this.romSet.get(VOWEL_ROM[idx], Math.max(1, this.K), this.dac());
  }
}

const IDEAL_DAC_TABLE = new Float32Array(16).map((_, i) => IDEAL_DAC(i));
