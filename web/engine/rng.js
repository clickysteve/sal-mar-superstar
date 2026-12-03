// Random sources.
//
// CentralPRNG models the "central, pseudo-random, binary number generator"
// (thesis p.36). Its length and clocking are undocumented: a 23-bit maximal
// LFSR (taps 23, 18) advanced 4 bits per nibble is used. RECONSTRUCTED.

export class CentralPRNG {
  constructor(seed = 0x5A1A3) {
    this.state = (seed & 0x7fffff) || 1;
  }
  bit() {
    const s = this.state;
    const b = ((s >> 22) ^ (s >> 17)) & 1;
    this.state = ((s << 1) | b) & 0x7fffff;
    return b;
  }
  nibble() {
    return (this.bit() << 3) | (this.bit() << 2) | (this.bit() << 1) | this.bit();
  }
}

// Small deterministic generator for tolerances and invented details
// (not part of the instrument's logic). mulberry32.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
