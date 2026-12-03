// Shared test helpers.
export function render(machine, seconds, block = 128) {
  const n = Math.round(seconds * machine.sr);
  const L = new Float32Array(n), R = new Float32Array(n);
  const bl = new Float32Array(block), br = new Float32Array(block);
  for (let i = 0; i < n; i += block) {
    const k = Math.min(block, n - i);
    machine.process(bl, br, k);
    L.set(bl.subarray(0, k), i); R.set(br.subarray(0, k), i);
  }
  return { L, R };
}

// Fundamental frequency by interpolated rising zero crossings (signal must be
// dominated by its fundamental).
export function zeroCrossFreq(x, sr) {
  const t = [];
  for (let i = 1; i < x.length; i++) {
    if (x[i - 1] < 0 && x[i] >= 0) t.push(i - 1 + x[i - 1] / (x[i - 1] - x[i]));
  }
  if (t.length < 3) return 0;
  return ((t.length - 1) * sr) / (t[t.length - 1] - t[0]);
}

export const cents = (a, b) => 1200 * Math.log2(a / b);

export function stats(x) {
  let peak = 0, sum = 0, nan = 0;
  for (const v of x) { if (v !== v) nan++; else { peak = Math.max(peak, Math.abs(v)); sum += v * v; } }
  return { peak, rms: Math.sqrt(sum / x.length), nan };
}

// Fraction of signal power at exact harmonics of f, by least-squares fit of
// DC plus a sine and cosine at every harmonic below Nyquist. The residual is
// inharmonic: aliasing (plus any noise). Precise to well below -80 dB.
export function harmonicFraction(x, sr, f) {
  const N = x.length;
  const K = Math.floor((sr / 2 - 1) / f);
  const P = 2 * K + 1;
  const cols = [];
  cols.push(new Float64Array(N).fill(1));
  for (let k = 1; k <= K; k++) {
    const c = new Float64Array(N), s = new Float64Array(N), om = (2 * Math.PI * k * f) / sr;
    for (let n = 0; n < N; n++) { c[n] = Math.cos(om * n); s[n] = Math.sin(om * n); }
    cols.push(c, s);
  }
  const A = Array.from({ length: P }, () => new Float64Array(P + 1));
  for (let i = 0; i < P; i++) {
    for (let j = i; j < P; j++) { let d = 0; const a = cols[i], b = cols[j]; for (let n = 0; n < N; n++) d += a[n] * b[n]; A[i][j] = A[j][i] = d; }
    let d = 0; const a = cols[i]; for (let n = 0; n < N; n++) d += a[n] * x[n]; A[i][P] = d;
  }
  for (let i = 0; i < P; i++) { // Gauss-Jordan with partial pivoting
    let piv = i; for (let r = i + 1; r < P; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]];
    for (let r = 0; r < P; r++) { if (r === i) continue; const m = A[r][i] / A[i][i]; for (let c = i; c <= P; c++) A[r][c] -= m * A[i][c]; }
  }
  const beta = A.map((row, i) => row[P] / row[i]);
  let mean = 0; for (const v of x) mean += v; mean /= N;
  let tot = 0, res = 0;
  for (let n = 0; n < N; n++) {
    let fit = 0; for (let i = 0; i < P; i++) fit += beta[i] * cols[i][n];
    tot += (x[n] - mean) ** 2; res += (x[n] - fit) ** 2;
  }
  return 1 - res / tot;
}

