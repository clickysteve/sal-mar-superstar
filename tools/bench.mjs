// Real-time factor of the engine per preset (single thread, block size 128).
// RTF = seconds of audio rendered per second of CPU; the AudioWorklet needs > 1,
// and a margin of 3x or more leaves room for the UI and the browser.
import { Machine } from '../web/engine/machine.js';
import { PRESETS } from '../web/engine/presets.js';
import { enableExtensions } from '../web/engine/extensions.js';

const sr = Number(process.env.SR || 48000);
const secs = Number(process.env.SECS || 10);
const B = 128;
const L = new Float32Array(B), R = new Float32Array(B);
const rows = [];
function bench(name, setup) {
  const m = new Machine(sr, 1969);
  setup(m);
  for (let i = 0; i < 200; i++) m.process(L, R, B); // warm-up / JIT
  const n = Math.round((secs * sr) / B);
  const t0 = process.hrtime.bigint();
  let worst = 0;
  const times = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = process.hrtime.bigint();
    m.process(L, R, B);
    const d = Number(process.hrtime.bigint() - a) / 1e6;
    times[i] = d;
    if (d > worst) worst = d;
  }
  times.sort();
  const p999 = times[Math.floor(n * 0.999)];
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const budget = (B / sr) * 1000;
  rows.push({ patch: name, rtf: ((secs * 1000) / ms).toFixed(1), 'avg ms/block': (ms / n).toFixed(4), 'p99.9 ms/block': p999.toFixed(3), 'worst ms/block': worst.toFixed(3), 'budget ms/block': budget.toFixed(3) });
}
for (const p of PRESETS) bench(p.id, (m) => p.build(m));
bench('construction+extensions', (m) => { PRESETS[0].build(m); const e = enableExtensions(m, true); e.listen = 0.5; e.feedback = 1; e.setResonance(3); });
console.log(`Sal-Mar Superstar engine benchmark: ${sr} Hz, ${secs} s per patch, node ${process.version}`);
console.table(rows);
