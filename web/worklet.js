// AudioWorklet for Sal-Mar Superstar: runs the engine through the EngineHost adapter
// (host.js), which the Node tests drive directly. The engine modules are unchanged.
import { EngineHost } from './host.js';

const SNAP_HZ = 30;
const SCOPE_N = 1024;

class SalMarProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.host = new EngineHost(sampleRate);
    this.scope = new Float32Array(SCOPE_N);
    this.scopeW = 0;
    this.snapEvery = Math.round(sampleRate / SNAP_HZ);
    this.sinceSnap = 0;
    this.cpu = 0;
    this.running = true;
    this.port.onmessage = (e) => this.onCommand(e.data);
    this.port.postMessage({ type: 'init', ...this.host.info() });
  }

  onCommand(c) {
    try {
      if (c.type === 'save') { this.port.postMessage({ type: 'patch', patch: this.host.patch(), purpose: c.purpose, id: c.id }); return; }
      if (c.type === 'shutdown') { this.running = false; return; }
      const rec = this.host.command(c);
      if (rec && !c.noUndo) this.port.postMessage({ type: 'undoable', ...rec });
      if (c.type === 'preset' || c.type === 'load') this.port.postMessage({ type: 'init', ...this.host.info() });
    } catch (err) {
      this.port.postMessage({ type: 'error', command: c.type, message: String((err && err.message) || err) });
    }
  }

  process(inputs, outputs) {
    if (!this.running) return false;
    const out = outputs[0];
    const L = out[0], R = out[1] || out[0];
    const t0 = currentTime;
    const start = typeof performance !== 'undefined' ? performance.now() : 0;
    this.host.m.process(L, R, L.length);
    if (start) {
      const ms = performance.now() - start;
      this.cpu += ((ms / ((L.length / sampleRate) * 1000)) - this.cpu) * 0.05;
    }
    const sc = this.scope;
    for (let i = 0; i < L.length; i++) { sc[this.scopeW] = (L[i] + R[i]) * 0.5; this.scopeW = (this.scopeW + 1) & (SCOPE_N - 1); }
    this.sinceSnap += L.length;
    if (this.sinceSnap >= this.snapEvery) {
      this.sinceSnap = 0;
      const s = this.host.snapshot();
      const scope = new Float32Array(SCOPE_N);
      for (let i = 0; i < SCOPE_N; i++) scope[i] = sc[(this.scopeW + i) & (SCOPE_N - 1)];
      s.scope = scope;
      s.cpu = this.cpu;
      s.t0 = t0;
      this.port.postMessage({ type: 'snap', s }, [scope.buffer]);
    }
    return true;
  }
}

registerProcessor('salmar', SalMarProcessor);
