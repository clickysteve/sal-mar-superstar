// Topology-preserving-transform state-variable filter (Zavalishin).
// Used for the 2-pole maximally flat OTA "smoother" (thesis Ch. III, Fig. 19).
export class SVF {
  constructor() {
    this.ic1 = 0;
    this.ic2 = 0;
  }
  // Returns low-pass output. g = tan(pi fc / sr), k = 1/Q.
  lp(x, g, k) {
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const v3 = x - this.ic2;
    const v1 = a1 * this.ic1 + a2 * v3;
    const v2 = this.ic2 + a2 * this.ic1 + a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    return v2;
  }
  reset() {
    this.ic1 = this.ic2 = 0;
  }
}

export function onePoleCoef(tau, sr) {
  return 1 - Math.exp(-1 / (tau * sr));
}

// Smoothed clamp used for the current splitters (mixer, locator): one side is
// fully cut off below 1 V and the other above 9 V, with a smooth knee into the
// linear region (thesis pp.39, 57: "the transitions from linear to saturating
// regions occur around 1 V and 9 V"). Knee width APPROXIMATE.
export function splitter(v, lo = 1, hi = 9, k = 0.06) {
  const x = (v - lo) / (hi - lo);
  let y;
  if (x <= 0) y = 0;
  else if (x < 2 * k) y = (x * x) / (4 * k);
  else if (x <= 1 - 2 * k) y = x - k;
  else if (x < 1) { const t = 1 - x; y = 1 - 2 * k - (t * t) / (4 * k); }
  else y = 1 - 2 * k;
  return y / (1 - 2 * k);
}
