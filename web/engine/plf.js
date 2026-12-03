import { ATTACK_MIN_VPS, ATTACK_MAX_VPS, DECAY_FACTOR } from './constants.js';

// Piecewise-linear function generator (thesis §4.3, Figs. 23-24).
// A slew-rate-limited follower: each 8-bit breakpoint word is 4 bits of
// amplitude (target voltage, 16 levels over 0..10 V) and 4 bits of rate.
// On reaching the target it *requests* a new word (AUTHENTIC), so its timing
// is self-clocked. Attack 1 V/s..1 V/ms; envelope decays are one octave faster
// (AUTHENTIC). Code 0 = slowest is RECONSTRUCTED.

export function rateCodeToVps(code) {
  return ATTACK_MIN_VPS * Math.pow(ATTACK_MAX_VPS / ATTACK_MIN_VPS, (code & 15) / 15);
}

export function ampCodeToVolts(code) {
  return (code & 15) * (10 / 15);
}

export class PLF {
  constructor(sr, isEnvelope = false) {
    this.sr = sr;
    this.isEnvelope = isEnvelope;
    this.value = 0;
    this.target = 0;
    this.ampCode = 0;
    this.rateCode = 8;
    this.vps = rateCodeToVps(8);
    this.requests = 0;
    this.request = null; // function () => [ampCode, rateCode] | null
    this.frozen = false; // when true, holds value (manual static control)
  }
  setWord(ampCode, rateCode) {
    this.ampCode = ampCode & 15;
    this.rateCode = rateCode & 15;
    this.target = ampCodeToVolts(this.ampCode);
    this.vps = rateCodeToVps(this.rateCode);
  }
  forceRequest() {
    if (this.request) {
      const w = this.request();
      if (w) { this.setWord(w[0], w[1]); this.requests++; }
    }
  }
  // Advance one sample. Returns value in volts.
  tick() {
    if (this.frozen) return this.value;
    const d = this.target - this.value;
    if (d === 0) {
      // breakpoint reached: comparator oscillates, request pulse issued
      this.forceRequest();
      return this.value;
    }
    let step = this.vps / this.sr;
    if (d < 0 && this.isEnvelope) step *= DECAY_FACTOR;
    if (Math.abs(d) <= step) this.value = this.target;
    else this.value += d > 0 ? step : -step;
    return this.value;
  }
}
