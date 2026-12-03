// Engine host: the adapter between the application shell and the Sal-Mar engine.
//
// The AudioWorklet (worklet.js) and the offline renderer (render-worker.js) both drive the
// engine through this class, and the Node tests drive it directly, so every command the
// interface can send is tested without a browser. It adds nothing to the sound: it routes
// commands to the unchanged engine modules in engine/ and, for edits, works out how to undo
// them (the engine itself knows nothing about undo).
//
// command(c) applies one command and returns an undo record for edits:
//   { label, key, undo: <command>, redo: <command> }
// or null for commands that are performance gestures (notes, panic) or not undoable.
import { Machine } from './engine/machine.js';
import { PRESETS } from './engine/presets.js';
import { enableExtensions, morphPatches, applyContinuous } from './engine/extensions.js';
import { MODE_NAMES } from './engine/voice.js';

export const DEFAULT_SEED = 1969;

const clone = (v) => (v == null || typeof v !== 'object' ? v : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v) : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(clone(a)) === JSON.stringify(clone(b));

export class EngineHost {
  constructor(sampleRate, presetId = 'construction') {
    this.sampleRate = sampleRate;
    this.m = new Machine(sampleRate, DEFAULT_SEED);
    this.presetId = null;
    this.morph = null;
    this.loadPreset(presetId);
  }

  loadPreset(id) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) throw new Error(`unknown patch "${id}"`);
    const ext = this.m.extensions ? this.m.extensions.toJSON() : null;
    this.m.reset(DEFAULT_SEED);
    p.build(this.m);
    // the extensions (if switched on) survive a change of patch, but never in direct-play mode
    if (ext) enableExtensions(this.m, true).fromJSON({ ...ext, directPlay: false });
    this.presetId = id;
  }

  loadPatch(patch, presetId = null) {
    this.m.load(patch);
    if (!patch.extensions) enableExtensions(this.m, false);
    this.presetId = presetId;
  }

  info() {
    return {
      sampleRate: this.sampleRate,
      presetId: this.presetId,
      fields: this.m.orch.map((O) => O.fields.map((f) => ({ id: f.id, label: f.label, bits: f.bits }))),
      modeNames: MODE_NAMES,
    };
  }

  patch() { return this.m.toJSON(); }

  // The undo command for c, from the machine's state before c is applied (or null).
  inverse(c) {
    const m = this.m;
    switch (c.type) {
      case 'set': {
        const old = m.get(c.path);
        if (old === undefined || typeof old === 'function') return null;
        return { type: 'set', path: c.path, value: clone(old) };
      }
      case 'field': {
        const f = m.orch[c.o] && m.orch[c.o].field(c.id);
        return f ? { type: 'field', o: c.o, id: c.id, value: f.get() } : null;
      }
      case 'steer': return m.orch[c.o] && c.id in m.orch[c.o].steer ? { type: 'steer', o: c.o, id: c.id, s: m.orch[c.o].steer[c.id] } : null;
      case 'mem': { const v = m.voices[c.vi]; return v ? { type: 'mem', vi: c.vi, which: c.which, data: Array.from(c.which === 'A' ? v.memA : v.memB) } : null; }
      case 'clockMem': return { type: 'clockMem', o: c.o, data: Array.from(m.orch[c.o].clock.mem) };
      case 'laneMem': { const L = laneOf(m, c); return L ? { ...c, data: Array.from(L.mem) } : null; }
      case 'ext': return m.extensions ? { type: 'extRestore', json: m.extensions.toJSON() } : { type: 'ext', on: false };
      case 'extRestore': return this.inverse({ type: 'ext' });
      case 'extSet': return m.extensions ? { type: 'extSet', key: c.key, value: m.extensions.toJSON()[c.key] } : null;
      case 'preset':
      case 'load': return { type: 'load', patch: this.patch(), presetId: this.presetId };
      default: return null;
    }
  }

  command(c) {
    const undo = this.inverse(c);
    this.apply(c);
    if (!undo) return null;
    const redo = c.type === 'preset' ? c : c.type === 'load' ? { type: 'load', patch: c.patch, presetId: c.presetId ?? null } : c;
    if (c.type !== 'preset' && c.type !== 'load' && same(this.inverse(c), undo)) return null; // no change
    return { label: labelOf(c), key: keyOf(c), undo, redo };
  }

  apply(c) {
    const m = this.m;
    switch (c.type) {
      case 'set': m.set(c.path, c.value); break;
      case 'field': m.orch[c.o].setField(c.id, c.value); break;
      case 'steer': m.orch[c.o].setSteer(c.id, c.s); break;
      case 'noteOn': m.noteOn(c.o, c.note, c.vel); break;
      case 'noteOff': m.noteOff(c.o, c.note); break;
      case 'preset': this.loadPreset(c.id); break;
      case 'load': this.loadPatch(c.patch, c.presetId ?? null); break;
      case 'mem': m.voices[c.vi].setMemory(c.which, c.data); break;
      case 'clockMem': m.orch[c.o].clock.mem.set(c.data.map((x) => x & 15)); break;
      case 'laneMem': { const L = laneOf(m, c); if (L) for (let i = 0; i < 16; i++) L.mem[i] = c.data[i] & 15; break; }
      case 'laneLoad': { const L = laneOf(m, c); if (L) L.gen.load(); break; }
      case 'ext': enableExtensions(m, c.on); break;
      case 'extRestore': enableExtensions(m, true).fromJSON(c.json); break;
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
      case 'panic':
        for (let o = 0; o < 4; o++) { m.orch[o].keyTransV = 0; m.orch[o].gate = true; }
        if (m.extensions) m.extensions.setDirectPlay(false);
        break;
      default: throw new Error(`unknown command "${c.type}"`);
    }
  }

  // The 30 Hz picture for the interface (the worklet adds its scope and CPU figures).
  snapshot() {
    const m = this.m, s = m.snapshot();
    s.ext = m.extensions ? m.extensions.toJSON() : null;
    s.supervisorAuto = m.supervisor.auto;
    s.master = m.master; s.reverbMix = m.reverbMix;
    s.presetId = this.presetId; s.name = m.name;
    return s;
  }

  // Offline: n samples of the current machine, 128 at a time as in the AudioWorklet.
  render(seconds, onProgress) {
    const n = Math.round(seconds * this.sampleRate);
    const L = new Float32Array(n), R = new Float32Array(n);
    const B = 128, bl = new Float32Array(B), br = new Float32Array(B);
    for (let i = 0; i < n; i += B) {
      this.m.process(bl, br, B);
      const k = Math.min(B, n - i);
      L.set(bl.subarray(0, k), i); R.set(br.subarray(0, k), i);
      if (onProgress && (i & 0xffff) === 0) onProgress(i / n);
    }
    return [L, R];
  }
}

export function laneOf(m, c) {
  const O = m.orch[c.o];
  if (!O) return null;
  if (c.lane === 'tempo') return O.clock.lane;
  if (c.lane === 'percInst') return O.perc && O.perc.instLane;
  if (c.lane === 'percInt') return O.perc && O.perc.intLane;
  return O.lanes[c.v] ? O.lanes[c.v][c.lane] : null;
}

const ORCH = 'ABCD';
function labelOf(c) {
  switch (c.type) {
    case 'set': return `change ${c.path.replace(/^orch\.(\d)\./, (_, o) => `${ORCH[o]} `).replace(/\./g, ' ')}`;
    case 'field': return `${ORCH[c.o]} ${c.id} lamps`;
    case 'steer': return `${ORCH[c.o]} ${c.id} steering`;
    case 'mem': return `waveshape memory ${c.which}`;
    case 'clockMem': return `${ORCH[c.o]} clock waveshape`;
    case 'laneMem': return `${ORCH[c.o]} ${c.lane} memory`;
    case 'ext': return c.on ? 'extensions on' : 'extensions off';
    case 'extRestore': return 'extensions on';
    case 'extSet': return `extension ${c.key}`;
    case 'preset': return 'load demo patch';
    case 'load': return 'load patch';
    default: return c.type;
  }
}
// Edits with the same key in quick succession (a drag) are one undo step.
function keyOf(c) {
  switch (c.type) {
    case 'set': return `set:${c.path}`;
    case 'field': return `field:${c.o}:${c.id}`;
    case 'mem': return `mem:${c.vi}:${c.which}`;
    case 'clockMem': return `clockMem:${c.o}`;
    case 'laneMem': return `laneMem:${c.o}:${c.v}:${c.lane}`;
    case 'extSet': return `extSet:${c.key}`;
    default: return `${c.type}:${Math.random()}`;
  }
}
