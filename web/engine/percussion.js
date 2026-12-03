import { PERC_INSTRUMENTS, PERC_TRIGGER_S } from './constants.js';
import { Lane } from './fsr.js';

// Percussion ensemble (thesis Ch. V, Figs. 25-26).
// Instrument: phase-shift oscillator held below oscillation; a 1 ms trigger
// discharges the bias capacitor, the circuit oscillates, then the bias recharges
// and the oscillation decays smoothly to zero. AUTHENTIC mechanism.
//
// Bongo values (p.69): R1 220k, R2 1M, C1 0.05uF; phase network C = 3.3 nF.
// f ~ 1/(2 pi R C sqrt 6) with R = 100k -> ~197 Hz; tau ~ (R1+R2) C1 = 61 ms.
// Which components set f and tau is inferred: APPROXIMATE. All other
// instruments are INVENTED within the documented family (p.69).
const BONGO_F = 1 / (2 * Math.PI * 100e3 * 3.3e-9 * Math.sqrt(6));
const BONGO_TAU = (220e3 + 1e6) * 0.05e-6;

export const INSTRUMENTS = [
  ['bass drum I', 52, 0.22], ['bass drum II', 68, 0.18],
  ['tom-tom low', 96, 0.16], ['tom-tom mid', 128, 0.13], ['tom-tom high', 168, 0.11],
  ['conga low', 182, 0.12], ['conga high', 236, 0.1],
  ['bongo (documented)', BONGO_F, BONGO_TAU], ['bongo high', 292, 0.05],
  ['slit drum', 380, 0.06],
  ['wood-block low', 660, 0.035], ['wood-block high', 910, 0.028],
  ['rim block', 1420, 0.022], ['claves', 2480, 0.018],
  ['castanets I', 3150, 0.011], ['castanets II', 4050, 0.009],
];

const THETA = 0.25; // bias at which oscillation ceases (set by R3, R4). APPROXIMATE

export class Percussion {
  constructor(sr) {
    this.sr = sr;
    this.inst = INSTRUMENTS.map(([name, f, tau]) => ({
      name, f, tau, active: false, t: 0, phase: 0, amp: 0, hits: 0,
    }));
    // lower memory: which instrument; upper memory: intensity (Fig. 26)
    this.instLane = new Lane({ taps: 0b1001, mode: 1, loadWord: 0b0111, modulus: 8, live: false,
      mem: [0, 9, 7, 9, 2, 9, 7, 13, 0, 9, 7, 9, 3, 11, 7, 13] });
    this.intLane = new Lane({ taps: 0b0110, mode: 1, loadWord: 0b1100, modulus: 8, live: false,
      mem: [15, 6, 10, 7, 12, 6, 10, 9, 15, 6, 10, 7, 12, 8, 11, 10] });
    this.enabled = false;
    this.fb = 5; this.lr = 5;
    this.level = 0;
    this.lastHit = -1;
  }
  get modulus() { return this.instLane.modulus; }
  set modulus(m) { this.instLane.modulus = m; this.intLane.modulus = m; }

  // Duration-clock step: counter advances, decoder routes the 1 ms trigger
  // to one instrument at the intensity from the upper memory.
  step() {
    if (!this.enabled) return;
    const which = this.instLane.advance();
    const inten = this.intLane.advance();
    if (inten === 0) { this.lastHit = -1; return; }
    const v = inten * (10 / 15);
    const gain = Math.pow(10, (-50 + 5 * v) / 20);
    const ins = this.inst[which % PERC_INSTRUMENTS];
    ins.active = true; ins.t = 0; ins.phase = 0; ins.amp = gain; ins.hits++;
    this.lastHit = which;
  }

  process() {
    if (!this.enabled && !this.anyActive) return 0;
    const dt = 1 / this.sr;
    let sum = 0, any = false;
    for (let i = 0; i < PERC_INSTRUMENTS; i++) {
      const s = this.inst[i];
      if (!s.active) continue;
      any = true;
      const t = s.t;
      const td = t > PERC_TRIGGER_S ? t - PERC_TRIGGER_S : 0;
      const decay = (Math.exp(-td / s.tau) - THETA) / (1 - THETA);
      if (decay <= 0) { s.active = false; continue; }
      const build = 1 - Math.exp(-t * s.f * 2.2); // oscillation build-up, a few cycles
      const a = decay * build;
      // transistor driven hard into oscillation: mild asymmetric clipping while strong
      const x = Math.sin(s.phase) * a * 1.8;
      const y = x > 0 ? Math.tanh(x) : Math.tanh(0.8 * x) / 0.8;
      sum += y * 0.55 * s.amp;
      s.phase += 2 * Math.PI * s.f * dt;
      if (s.phase > 2 * Math.PI) s.phase -= 2 * Math.PI;
      s.t = t + dt;
    }
    this.anyActive = any;
    this.level += (Math.abs(sum) - this.level) * 0.001;
    return sum;
  }
}
