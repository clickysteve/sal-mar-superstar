// Programmable binary sequence generation (thesis Ch. VII, Figs. 32-34).

// Shift-register modes of the 74194 (S1 S0): AUTHENTIC.
export const HOLD = 0, RIGHT = 1, LEFT = 2, LOAD = 3;
export const MODE_NAMES = ['HOLD', 'RIGHT', 'LEFT', 'LOAD'];

function parity4(x) {
  x ^= x >> 2;
  x ^= x >> 1;
  return x & 1;
}

// One step of the Fig. 33 generator. state: QA..QD as bits 3..0 (QA = MSB,
// RECONSTRUCTED bit order). taps: feedback-select bits in the same order.
// Each Q is NANDed with its select bit and the four NAND outputs go through an
// XOR tree; the four inversions cancel, so feedback = XOR of (Q AND select).
export function nextState(state, taps, mode, loadWord = 0) {
  const fb = parity4(state & taps);
  switch (mode) {
    case RIGHT: return (fb << 3) | (state >> 1);
    case LEFT: return ((state << 1) & 0xf) | fb;
    case LOAD: return loadWord & 0xf;
    default: return state;
  }
}

// N-bit variant (cascaded 74194s), used for macro generators and the supervisor.
export function nextStateN(state, taps, mode, loadWord, bits) {
  const mask = (1 << bits) - 1;
  let x = state & taps, fb = 0;
  while (x) { fb ^= x & 1; x >>= 1; }
  switch (mode) {
    case RIGHT: return (fb << (bits - 1)) | (state >> 1);
    case LEFT: return ((state << 1) & mask) | fb;
    case LOAD: return loadWord & mask;
    default: return state;
  }
}

export class SequenceGenerator {
  constructor({ taps = 0b0011, mode = RIGHT, loadWord = 0b1000, state = null } = {}) {
    this.taps = taps & 0xf;
    this.mode = mode;
    this.loadWord = loadWord & 0xf;
    this.state = state === null ? this.loadWord : state & 0xf;
  }
  step() {
    this.state = nextState(this.state, this.taps, this.mode, this.loadWord);
    return this.state;
  }
  load(word = this.loadWord) {
    this.state = word & 0xf;
  }
}

// Programmable window detector (Fig. 34, two 7485s): W = 1 <=> L <= X <= U. AUTHENTIC.
export function inWindow(x, lo, hi) {
  return x >= lo && x <= hi;
}

// A lane is a local recirculating memory (16 x 4 RAM addressed by a
// programmable-modulus counter, p.90) fed by a sequence generator.
// LIVE: each new generator word is also written to memory. LOOP: memory recirculates.
// One generator per lane is a simplification of the thesis's centralised
// generator + transfer bus. RECONSTRUCTED.
export class Lane {
  constructor(opts = {}) {
    this.gen = new SequenceGenerator(opts);
    this.mem = new Uint8Array(16);
    if (opts.mem) for (let i = 0; i < 16; i++) this.mem[i] = opts.mem[i] & 0xf;
    this.modulus = opts.modulus || 16;
    this.addr = 0;
    this.live = opts.live !== undefined ? opts.live : true;
    this.windowOn = !!opts.windowOn;
    this.lo = opts.lo !== undefined ? opts.lo : 0;
    this.hi = opts.hi !== undefined ? opts.hi : 15;
    this.out = opts.initial !== undefined ? opts.initial : this.gen.state;
    this.rejected = false;
    this.ticks = 0; // for UI flashing
  }
  advance() {
    let w;
    if (this.live) {
      w = this.gen.step();
      this.mem[this.addr] = w;
    } else {
      w = this.mem[this.addr];
    }
    this.lastAddr = this.addr;
    this.addr = (this.addr + 1) % Math.max(1, Math.min(16, this.modulus));
    this.ticks++;
    // Information filtering: a word outside the window is not passed on;
    // the parameter keeps its previous value. RECONSTRUCTED policy.
    if (this.windowOn && !inWindow(w, this.lo, this.hi)) {
      this.rejected = true;
      return this.out;
    }
    this.rejected = false;
    this.out = w;
    return w;
  }
  reset() {
    this.addr = 0;
    this.gen.load();
  }
  toJSON() {
    return {
      taps: this.gen.taps, mode: this.gen.mode, loadWord: this.gen.loadWord,
      modulus: this.modulus, live: this.live, windowOn: this.windowOn,
      lo: this.lo, hi: this.hi, mem: Array.from(this.mem),
      state: this.gen.state, out: this.out, addr: this.addr,
    };
  }
  fromJSON(j) {
    if (!j) return;
    if (j.taps !== undefined) this.gen.taps = j.taps & 0xf;
    if (j.mode !== undefined) this.gen.mode = j.mode;
    if (j.loadWord !== undefined) { this.gen.loadWord = j.loadWord & 0xf; this.gen.load(); }
    if (j.modulus !== undefined) this.modulus = j.modulus;
    if (j.live !== undefined) this.live = j.live;
    if (j.windowOn !== undefined) this.windowOn = j.windowOn;
    if (j.lo !== undefined) this.lo = j.lo;
    if (j.hi !== undefined) this.hi = j.hi;
    if (j.mem) for (let i = 0; i < 16; i++) this.mem[i] = (j.mem[i] || 0) & 0xf;
    this.addr = j.addr !== undefined ? j.addr % 16 : 0;
    this.out = this.live ? this.gen.state : this.mem[0];
    if (j.state !== undefined) this.gen.state = j.state & 0xf;
    if (j.out !== undefined) this.out = j.out & 0xf;
  }
}

// State graph of a 4-bit generator: successor of every state and the cycle
// containing each state. Used by the UI to reveal what a tap setting does.
export function stateGraph(taps, mode) {
  const next = new Array(16);
  for (let s = 0; s < 16; s++) next[s] = nextState(s, taps, mode, 0);
  // cycle detection
  const cycleOf = new Array(16).fill(-1);
  const cycles = [];
  for (let s = 0; s < 16; s++) {
    if (cycleOf[s] !== -1) continue;
    const seen = new Map();
    let x = s, i = 0;
    while (!seen.has(x) && cycleOf[x] === -1) { seen.set(x, i++); x = next[x]; }
    if (cycleOf[x] === -1 && seen.has(x)) {
      const cyc = [];
      let y = x;
      do { cyc.push(y); y = next[y]; } while (y !== x);
      const id = cycles.length;
      cycles.push(cyc);
      for (const c of cyc) cycleOf[c] = id;
    }
  }
  // transient states inherit the cycle they fall into
  const fallsInto = new Array(16);
  for (let s = 0; s < 16; s++) {
    let x = s, n = 0;
    while (cycleOf[x] === -1 && n < 32) { x = next[x]; n++; }
    fallsInto[s] = cycleOf[x];
  }
  return { next, cycles, cycleOf, fallsInto };
}

export function periodFrom(state, taps, mode) {
  const g = stateGraph(taps, mode);
  const c = g.fallsInto[state];
  return c >= 0 ? g.cycles[c].length : 0;
}
