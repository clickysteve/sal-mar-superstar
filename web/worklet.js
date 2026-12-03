// AudioWorklet host for the Sal-Mar engine. The engine modules are shared,
// unchanged, with the Node test suite.
import { Machine } from './engine/machine.js';
import { PRESETS } from './engine/presets.js';
import { enableExtensions, morphPatches, applyContinuous } from './engine/extensions.js';
import { MODE_NAMES } from './engine/voice.js';

const SNAP_HZ = 30;
const SCOPE_N = 1024;

class SalMarProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.m = new Machine(sampleRate, 1969);
    this.loadPreset('construction');
    this.scope = new Float32Array(SCOPE_N);
    this.scopeW = 0;
    this.snapEvery = Math.round(sampleRate / SNAP_HZ);
    this.sinceSnap = 0;
    this.cpu = 0;
    this.morph = null;
    this.port.onmessage = (e) => this.command(e.data);
    this.sendInit();
  }

  loadPreset(id) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    const ext = this.m.extensions ? this.m.extensions.toJSON() : null;
    this.m.reset(1969);
    p.build(this.m);
    if (ext) enableExtensions(this.m, true).fromJSON({ ...ext, directPlay: false });
    this.presetId = id;
  }

  sendInit() {
    this.port.postMessage({
      type: 'init',
      sampleRate,
      presetId: this.presetId,
      fields: this.m.orch.map((O) => O.fields.map((f) => ({ id: f.id, label: f.label, bits: f.bits }))),
      modeNames: MODE_NAMES,
    });
  }

  command(c) {
    const m = this.m;
    try {
      switch (c.type) {
        case 'set': m.set(c.path, c.value); break;
        case 'field': m.orch[c.o].setField(c.id, c.value); break;
        case 'steer': m.orch[c.o].setSteer(c.id, c.s); break;
        case 'noteOn': m.noteOn(c.o, c.note, c.vel); break;
        case 'noteOff': m.noteOff(c.o, c.note); break;
        case 'preset': this.loadPreset(c.id); this.sendInit(); break;
        case 'load': m.load(c.patch); if (!c.patch.extensions) enableExtensions(m, false); this.presetId = null; this.sendInit(); break;
        case 'save': this.port.postMessage({ type: 'patch', patch: m.toJSON(), purpose: c.purpose }); break;
        case 'mem': m.voices[c.vi].setMemory(c.which, c.data); break;
        case 'clockMem': m.orch[c.o].clock.mem.set(c.data.map((x) => x & 15)); break;
        case 'laneMem': { const L = laneOf(m, c); if (L) for (let i = 0; i < 16; i++) L.mem[i] = c.data[i] & 15; break; }
        case 'laneLoad': { const L = laneOf(m, c); if (L) L.gen.load(); break; }
        case 'ext': enableExtensions(m, c.on); break;
        case 'extSet': {
          const e = m.extensions;
          if (!e) break;
          if (c.key === 'resonance') e.setResonance(c.value);
          else if (c.key === 'directPlay') e.setDirectPlay(c.value);
          else e[c.key] = c.value;
          break;
        }
        case 'morphSet': this.morph = { a: c.a, b: c.b }; break;
        case 'morph': if (this.morph) applyContinuous(m, morphPatches(this.morph.a, this.morph.b, c.t)); break;
        case 'panic': for (let o = 0; o < 4; o++) { m.orch[o].keyTransV = 0; m.orch[o].gate = true; } if (m.extensions) { m.extensions.setDirectPlay(false); } break;
        case 'reseed': m.reset(c.seed); this.presetId = null; this.sendInit(); break;
        default: break;
      }
    } catch (err) {
      this.port.postMessage({ type: 'error', message: String(err && err.message || err) });
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const L = out[0], R = out[1] || out[0];
    const t0 = currentTime;
    const start = typeof performance !== 'undefined' ? performance.now() : 0;
    this.m.process(L, R, L.length);
    if (start) {
      const ms = performance.now() - start;
      this.cpu += ((ms / ((L.length / sampleRate) * 1000)) - this.cpu) * 0.05;
    }
    const sc = this.scope;
    for (let i = 0; i < L.length; i++) { sc[this.scopeW] = (L[i] + R[i]) * 0.5; this.scopeW = (this.scopeW + 1) & (SCOPE_N - 1); }
    this.sinceSnap += L.length;
    if (this.sinceSnap >= this.snapEvery) {
      this.sinceSnap = 0;
      const s = this.m.snapshot();
      const scope = new Float32Array(SCOPE_N);
      for (let i = 0; i < SCOPE_N; i++) scope[i] = sc[(this.scopeW + i) & (SCOPE_N - 1)];
      s.scope = scope;
      s.cpu = this.cpu;
      s.ext = this.m.extensions ? this.m.extensions.toJSON() : null;
      s.supervisorAuto = this.m.supervisor.auto;
      s.master = this.m.master; s.reverbMix = this.m.reverbMix;
      s.presetId = this.presetId; s.name = this.m.name;
      s.t0 = t0;
      this.port.postMessage({ type: 'snap', s }, [scope.buffer]);
    }
    return true;
  }
}

function laneOf(m, c) {
  if (c.lane === 'tempo') return m.orch[c.o].clock.lane;
  if (c.lane === 'percInst') return m.orch[c.o].perc && m.orch[c.o].perc.instLane;
  if (c.lane === 'percInt') return m.orch[c.o].perc && m.orch[c.o].perc.intLane;
  return m.orch[c.o].lanes[c.v][c.lane];
}

registerProcessor('salmar', SalMarProcessor);
