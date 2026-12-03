import { DAC_RESISTORS, WAVE_SAMPLES } from './constants.js';

// Diode-resistor DAC (Fig. 10): bit i contributes conductance 1/R_i.
// Resistors 10k, 20k, 39k, 82k are not exactly binary-weighted. AUTHENTIC.
const G = DAC_RESISTORS.map((r) => 1 / r);
const GMAX = G.reduce((a, b) => a + b, 0);
export const DAC_TABLE = new Float32Array(16);
for (let code = 0; code < 16; code++) {
  let g = 0;
  for (let b = 0; b < 4; b++) if (code & (8 >> b)) g += G[b];
  DAC_TABLE[code] = g / GMAX;
}
export const IDEAL_DAC = (code) => code / 15;

export const TABLE_SIZE = 512;
const MASK = TABLE_SIZE - 1;
const COS = new Float32Array(TABLE_SIZE);
const SIN = new Float32Array(TABLE_SIZE);
for (let i = 0; i < TABLE_SIZE; i++) {
  COS[i] = Math.cos((2 * Math.PI * i) / TABLE_SIZE);
  SIN[i] = Math.sin((2 * Math.PI * i) / TABLE_SIZE);
}

export const MAX_HARMONICS = 48; // first image band retained (see docs/03 §2.3)
const K_STEPS = [48, 40, 32, 24, 16, 12, 8, 6, 4, 3, 2, 1];

export function harmonicLimit(f, sr) {
  const k = Math.floor((0.45 * sr) / Math.max(f, 1));
  for (const s of K_STEPS) if (s <= k) return s;
  return 1;
}

// Fourier coefficients of the zero-order-hold staircase built from 32 DAC levels:
// c_k = (1/32) X[k mod 32] sinc(k/32) e^{-i pi k/32}. Returns {re, im} for k = 0..K.
const C32 = new Float64Array(WAVE_SAMPLES), S32 = new Float64Array(WAVE_SAMPLES);
for (let i = 0; i < WAVE_SAMPLES; i++) { C32[i] = Math.cos((2 * Math.PI * i) / WAVE_SAMPLES); S32[i] = Math.sin((2 * Math.PI * i) / WAVE_SAMPLES); }
const SINC = new Float64Array(MAX_HARMONICS + 1), PHC = new Float64Array(MAX_HARMONICS + 1), PHS = new Float64Array(MAX_HARMONICS + 1);
for (let k = 1; k <= MAX_HARMONICS; k++) {
  const x = k / WAVE_SAMPLES;
  SINC[k] = Math.sin(Math.PI * x) / (Math.PI * x);
  PHC[k] = Math.cos((-Math.PI * k) / WAVE_SAMPLES);
  PHS[k] = Math.sin((-Math.PI * k) / WAVE_SAMPLES);
}

// Fourier coefficients of the zero-order-hold staircase built from 32 DAC levels:
// c_k = (1/32) X[k mod 32] sinc(k/32) e^{-i pi k/32}. Returns {re, im} for k = 0..K.
export function staircaseSpectrum(levels, K = MAX_HARMONICS) {
  const N = WAVE_SAMPLES;
  const Xr = new Float64Array(N), Xi = new Float64Array(N);
  for (let m = 0; m < N; m++) {
    let r = 0, im = 0;
    for (let j = 0; j < N; j++) {
      const idx = (m * j) & (N - 1); // e^{-i 2 pi m j / N}
      r += levels[j] * C32[idx];
      im -= levels[j] * S32[idx];
    }
    Xr[m] = r; Xi[m] = im;
  }
  const re = new Float64Array(K + 1), imOut = new Float64Array(K + 1);
  for (let k = 1; k <= K; k++) {
    const m = k % N;
    const ar = (Xr[m] / N) * SINC[k], ai = (Xi[m] / N) * SINC[k];
    re[k] = ar * PHC[k] - ai * PHS[k];
    imOut[k] = ar * PHS[k] + ai * PHC[k];
  }
  return { re, im: imOut };
}

// Render a band-limited single cycle (DC removed) from 32 nibbles.
export function buildTable(nibbles, K, out, dac = DAC_TABLE) {
  const levels = new Float64Array(WAVE_SAMPLES);
  for (let j = 0; j < WAVE_SAMPLES; j++) levels[j] = dac[nibbles[j] & 15];
  const { re, im } = staircaseSpectrum(levels, K);
  return synthesize(re, im, K, out);
}

// Cache of band-limited renderings of one 32 x 4 memory, one slot per harmonic
// budget K. A memory write invalidates all slots (version bump); a pitch change
// only selects another slot, rendered on first use. No allocation after warm-up
// except the spectrum, which is recomputed only when the memory changes.
const K_INDEX = {};
K_STEPS.forEach((k, i) => { K_INDEX[k] = i; });

export class TableSet {
  constructor() {
    this.slots = K_STEPS.map(() => ({ t: new Float32Array(TABLE_SIZE), v: -1 }));
    this.version = 0;
    this.specVersion = -1;
    this.levels = new Float64Array(WAVE_SAMPLES);
    this.spec = null;
    this.renders = 0;
  }
  invalidate() { this.version++; }
  get(nibbles, K, dac = DAC_TABLE) {
    const slot = this.slots[K_INDEX[K] ?? 0];
    if (slot.v === this.version) return slot.t;
    if (this.specVersion !== this.version) {
      for (let j = 0; j < WAVE_SAMPLES; j++) this.levels[j] = dac[nibbles[j] & 15];
      this.spec = staircaseSpectrum(this.levels, MAX_HARMONICS);
      this.specVersion = this.version;
    }
    synthesize(this.spec.re, this.spec.im, K, slot.t);
    slot.v = this.version;
    this.renders++;
    return slot.t;
  }
}

function synthesize(re, im, K, out) {
  out.fill(0);
  for (let k = 1; k <= K; k++) {
    const a = 2 * re[k], b = -2 * im[k];
    if (Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9) continue;
    let idx = 0;
    for (let n = 0; n < TABLE_SIZE; n++) {
      out[n] += a * COS[idx] + b * SIN[idx];
      idx = (idx + k) & MASK;
    }
  }
  return out;
}

// Cubic Hermite read; phase in [0, 1).
export function readTable(t, phase) {
  const x = phase * TABLE_SIZE;
  const i = x | 0;
  const f = x - i;
  const y0 = t[(i - 1) & MASK], y1 = t[i & MASK], y2 = t[(i + 1) & MASK], y3 = t[(i + 2) & MASK];
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * f + c2) * f + c1) * f + y1;
}

// Naive (aliasing) staircase, used only by tests to compare against.
export function naiveStaircase(nibbles, phase, dac = DAC_TABLE) {
  return dac[nibbles[Math.floor(phase * WAVE_SAMPLES) & 31] & 15];
}

// Vowel "ROM" contents. The thesis documents a central read-only memory of
// vowel waveshapes (p.37) but not its data. These are INVENTED: single cycles
// synthesised from textbook formants at a 125 Hz fundamental, quantised to 32 x 4 bits.
const VOWEL_FORMANTS = {
  a: [[730, 1], [1090, 0.5], [2440, 0.25]],
  e: [[530, 1], [1840, 0.45], [2480, 0.25]],
  i: [[270, 1], [2290, 0.35], [3010, 0.2]],
  o: [[570, 1], [840, 0.6], [2410, 0.15]],
  u: [[300, 1], [870, 0.4], [2240, 0.1]],
};
export const VOWELS = Object.keys(VOWEL_FORMANTS);
export const VOWEL_ROM = VOWELS.map((v) => {
  const f0 = 125, n = WAVE_SAMPLES, x = new Float64Array(n);
  for (let h = 1; h <= 16; h++) {
    const fh = h * f0;
    let amp = 0;
    for (const [F, g] of VOWEL_FORMANTS[v]) amp += g / (1 + Math.pow((fh - F) / 90, 2));
    amp /= h * 0.6;
    for (let j = 0; j < n; j++) x[j] += amp * Math.cos((2 * Math.PI * h * j) / n);
  }
  let lo = Infinity, hi = -Infinity;
  for (const v2 of x) { lo = Math.min(lo, v2); hi = Math.max(hi, v2); }
  return Uint8Array.from(x, (v2) => Math.round(((v2 - lo) / (hi - lo)) * 15));
});
