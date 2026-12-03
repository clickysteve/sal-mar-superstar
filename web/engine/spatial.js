import { N_SPEAKERS, REGISTER_LENGTHS, GATE_TAU } from './constants.js';

// Sound distribution control (thesis Ch. VI, Figs. 27-29).
// 24 cells split into six circular registers of lengths 3,4,5,3,4,5 (AUTHENTIC),
// joined by a 6x6 commutating matrix: bit (i,j) = 1 sends register i's serial
// output to register j's serial input (AUTHENTIC). Several sources into one
// input are ORed; no source gives 0 (RECONSTRUCTED). Reverse shifting uses the
// transposed matrix (RECONSTRUCTED).
export const REG_START = [];
{
  let s = 0;
  for (const L of REGISTER_LENGTHS) { REG_START.push(s); s += L; }
}

export function ringMatrix() {
  const m = [];
  for (let i = 0; i < 6; i++) { m.push(new Array(6).fill(0)); m[i][(i + 1) % 6] = 1; }
  return m;
}

export class Distribution {
  constructor(sr) {
    this.sr = sr;
    this.bits = new Uint8Array(N_SPEAKERS);
    this.levels = new Float32Array(N_SPEAKERS);
    this.matrix = ringMatrix();
    this.dir = 1;     // 1 forward, -1 reverse
    this.div = 1;     // shift every div clock ticks (RECONSTRUCTED)
    this.count = 0;
    this.enabled = true;
    this.coef = 1 - Math.exp(-1 / (GATE_TAU * sr));
    this.bits[0] = 1;
  }
  load(pattern) {
    for (let i = 0; i < N_SPEAKERS; i++) this.bits[i] = pattern[i] ? 1 : 0;
  }
  tick() {
    if (!this.enabled) return;
    this.count++;
    if (this.count < this.div) return;
    this.count = 0;
    this.shift();
  }
  shift() {
    const b = this.bits;
    const outs = new Array(6);
    if (this.dir > 0) {
      for (let r = 0; r < 6; r++) outs[r] = b[REG_START[r] + REGISTER_LENGTHS[r] - 1];
      for (let r = 0; r < 6; r++) {
        const s = REG_START[r], L = REGISTER_LENGTHS[r];
        let inp = 0;
        for (let i = 0; i < 6; i++) if (this.matrix[i][r] && outs[i]) inp = 1;
        for (let k = L - 1; k > 0; k--) b[s + k] = b[s + k - 1];
        b[s] = inp;
      }
    } else {
      for (let r = 0; r < 6; r++) outs[r] = b[REG_START[r]];
      for (let r = 0; r < 6; r++) {
        const s = REG_START[r], L = REGISTER_LENGTHS[r];
        let inp = 0;
        for (let j = 0; j < 6; j++) if (this.matrix[r][j] && outs[j]) inp = 1;
        for (let k = 0; k < L - 1; k++) b[s + k] = b[s + k + 1];
        b[s + L - 1] = inp;
      }
    }
  }
  // Advance gate envelopes by n samples (block update; 12 ms RC).
  smooth(n) {
    const c = 1 - Math.pow(1 - this.coef, n);
    for (let i = 0; i < N_SPEAKERS; i++) this.levels[i] += (this.bits[i] - this.levels[i]) * c;
  }
  toJSON() {
    return { bits: Array.from(this.bits), matrix: this.matrix.map((r) => r.slice()), dir: this.dir, div: this.div, enabled: this.enabled };
  }
  fromJSON(j) {
    if (!j) return;
    if (j.bits) this.load(j.bits);
    if (j.matrix) this.matrix = j.matrix.map((r) => r.slice());
    if (j.dir) this.dir = j.dir;
    if (j.div) this.div = j.div;
    if (j.enabled !== undefined) this.enabled = j.enabled;
  }
}

// Virtual speaker ring for stereo rendering (APPROXIMATE stand-in for 24
// physical loudspeakers): speaker i at azimuth i * 15 degrees, 0 = front.
export const SPEAKER_AZ = Array.from({ length: N_SPEAKERS }, (_, i) => (i * 2 * Math.PI) / N_SPEAKERS);
export const SPEAKER_PAN = SPEAKER_AZ.map((az) => {
  const x = Math.sin(az), y = Math.cos(az);
  const a = ((x + 1) * Math.PI) / 4;
  return { l: Math.cos(a), r: Math.sin(a), front: (1 + y) / 2, back: (1 - y) / 2 };
});
