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
