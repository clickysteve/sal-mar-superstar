// Spring reverberator (thesis p.60 mentions one per channel, mixed in
// programmable amounts, without describing it). APPROXIMATE model: a chain of
// first-order all-pass sections (spring dispersion "chirp") inside a damped
// feedback delay loop.
export class Spring {
  constructor(sr, delayS = 0.037, seedOffset = 0) {
    this.sr = sr;
    this.len = Math.max(8, Math.floor(sr * (delayS + seedOffset)));
    this.buf = new Float32Array(this.len);
    this.w = 0;
    this.ap = new Float32Array(10);
    this.apA = -0.62;
    this.lp = 0;
    this.fb = 0.62;
    this.damp = 0.35;
  }
  process(x) {
    let y = this.buf[this.w];
    // dispersion
    let v = y;
    const a = this.apA;
    for (let i = 0; i < this.ap.length; i++) {
      const z = this.ap[i];
      const out = a * v + z;
      this.ap[i] = v - a * out;
      v = out;
    }
    this.lp += (v - this.lp) * (1 - this.damp);
    this.buf[this.w] = x + this.lp * this.fb;
    this.w = (this.w + 1) % this.len;
    return v;
  }
}
