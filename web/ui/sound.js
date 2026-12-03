import { el, tag, mwin, Scene, T, ON, AREAS, faint, fill, alpha, lamp, text, head, fmtHz, noteName, bitsOf } from './common.js';
import { DAC_TABLE } from '../engine/wavetable.js';

const MODE_LABEL = ['00 window', '01 inhibit', '10 B through', '11 both'];
const SOURCES = ['PRNG', 'a', 'e', 'i', 'o', 'u'];
const DESTS = ['none', 'pitch', 'timbre', 'amplitude', 'smoother'];
const HIST = 150;

// SOUND zoom: the two voice modules of one orchestra as their signal chain
// (Fig. 3): pitch word -> exponential converter -> counter scanning two
// 32 x 4 memories -> DACs (B phase-inverted) -> OTA mixer with write windows
// -> pitch-tracking smoother -> attenuator -> locator.
export class SoundView {
  constructor(root, app) {
    this.app = app;
    this.hist = [0, 1, 2, 3, 4, 5, 6, 7].map(() => ({ loud: new Float32Array(HIST), timb: new Float32Array(HIST), i: 0 }));
    this.t = 0;
    root.append(el('p', { class: 'hint' },
      'Signal chain of Fig. 3 ', tag('auth'), '. Memories are written only while the mixer silences them ', tag('auth', 'pp.35-37'),
      ' (dashed frame: being written). Band-limited playback of the staircase ', tag('approx'), '. Drag on the memory bars to draw a waveshape.'));
    this.voicesEl = el('div', { class: 'voices' });
    root.append(this.voicesEl);
    this.scenes = [];
    this.ctrls = [];
    this.wins = [];
    for (let v = 0; v < 2; v++) {
      const w = mwin(`VOICE ${v + 1}`);
      this.voicesEl.append(w.win);
      this.wins.push(w);
      this.scenes.push(new Scene(w.body, 250, { label: `voice ${v + 1} signal chain` }));
      const ctl = el('div', {});
      w.body.append(ctl);
      this.ctrls.push(this.buildControls(ctl, v));
    }
  }

  buildControls(root, v) {
    const app = this.app;
    const vp = () => `orch.${app.o}.voices.${v}`;
    const setv = (k, val) => { app.send({ type: 'set', path: `${vp()}.${k}`, value: val }); app.refreshPatch(); };
    const modeBtns = MODE_LABEL.map((m, i) => el('button', { title: ['00: write both memories inside their windows', '01: inhibit writing', '10: memory B writes through', '11: both'][i], onclick: () => app.send({ type: 'field', o: app.o, id: `v${v}.wmode`, value: i }) }, m));
    const srcBtns = SOURCES.map((m, i) => el('button', { title: i ? `Write the invented vowel ROM "${m}"` : 'Write pseudo-random data (documented)', onclick: () => setv('source', i) }, m));
    const edo = el('select', { 'aria-label': 'steps per octave', onchange: (e) => setv('edo', +e.target.value) }, [12, 16, 17, 18, 19, 20].map((n) => el('option', { value: n }, `${n}`)));
    const range = (k, label, min, max, step) => {
      const inp = el('input', { type: 'range', min, max, step, 'aria-label': label, oninput: (e) => setv(k, +e.target.value) });
      return [el('label', {}, label, ' ', inp), inp];
    };
    const [ratioL, ratio] = range('ratio', 'smoother × f', 1, 32, 0.1);
    const [pertL, perturb] = range('perturb', 'perturb (oct)', -4, 4, 0.01);
    const [fbL, fb] = range('fb', 'front↔back', 0, 10, 0.01);
    const [lrL, lr] = range('lr', 'left↔right', 0, 10, 0.01);
    const [depL, depth] = range('modDepth', 'depth', -4, 4, 0.01);
    const src = el('select', { 'aria-label': 'coupling source', onchange: (e) => setv('modSrc', +e.target.value) },
      el('option', { value: -1 }, 'no coupling'), [0, 1, 2, 3, 4, 5, 6, 7].map((i) => el('option', { value: i }, `from ${ON[i >> 1]}${(i & 1) + 1}`)));
    const dest = el('select', { 'aria-label': 'coupling destination', onchange: (e) => setv('modDest', +e.target.value) }, DESTS.map((d, i) => el('option', { value: i }, d)));
    const ideal = el('input', { type: 'checkbox', onchange: (e) => setv('idealDac', e.target.checked) });
    const tol = el('input', { type: 'checkbox', onchange: (e) => setv('toleranceOn', e.target.checked) });
    root.append(
      el('div', { class: 'row' }, el('label', {}, 'write mode C1C2 ', tag('auth')), el('span', { class: 'seg' }, modeBtns),
        el('label', {}, 'data ', tag('auth', 'PRNG'), ' / ROM ', tag('inv', 'vowel contents invented')), el('span', { class: 'seg' }, srcBtns)),
      el('div', { class: 'row' }, el('label', {}, 'steps/oct ', edo, ' ', tag('auth', 'p.26')), ratioL, pertL, el('span', {}, tag('recon', 'ratio and range of the smoother are inferred'))),
      el('div', { class: 'row' }, el('label', {}, 'coupling ', tag('auth', 'p.15')), src, dest, depL, fbL, lrL),
      el('div', { class: 'row' }, el('label', {}, ideal, 'ideal binary DAC ', tag('inv', 'a modern switch')), el('label', {}, tol, '0.2 % component tolerance ', tag('auth', 'p.30'))),
    );
    return { modeBtns, srcBtns, edo, ratio, perturb, fb, lr, depth, src, dest, ideal, tol };
  }

  render(s) {
    const o = this.app.o, O = s.orch[o];
    this.t += 1;
    if (this.areaFor !== o) { this.voicesEl.dataset.area = AREAS[o]; this.wins.forEach((w, v) => { w.titleEl.textContent = `VOICE ${ON[o]}${v + 1} · SIGNAL CHAIN`; }); this.areaFor = o; }
    const p = this.app.patchCache;
    O.voices.forEach((V, v) => {
      const vi = o * 2 + v;
      const H = this.hist[vi];
      H.loud[H.i] = V.loud; H.timb[H.i] = V.w; H.i = (H.i + 1) % HIST;
      this.drawVoice(this.scenes[v], s, o, v, V, H);
      // sync controls
      const C = this.ctrls[v];
      const act = document.activeElement;
      C.modeBtns.forEach((b, i) => b.classList.toggle('on', i === V.mode));
      C.srcBtns.forEach((b, i) => b.classList.toggle('on', i === V.source));
      if (act !== C.edo) C.edo.value = V.edo;
      if (act !== C.fb) C.fb.value = V.fb;
      if (act !== C.lr) C.lr.value = V.lr;
      if (act !== C.depth) C.depth.value = V.modDepth;
      if (act !== C.src) C.src.value = V.modSrc;
      if (act !== C.dest) C.dest.value = V.modDest;
      const pv = p && p.orch[o].voices[v];
      if (pv) {
        if (act !== C.ratio) C.ratio.value = pv.ratio;
        if (act !== C.perturb) C.perturb.value = pv.perturb;
        C.ideal.checked = !!pv.idealDac;
      }
      C.tol.checked = !!V.toleranceOn;
    });
    // other voices' histories keep running so switching orchestras is seamless
    s.orch.forEach((OO, oo) => { if (oo !== o) OO.voices.forEach((V, v) => { const H = this.hist[oo * 2 + v]; H.loud[H.i] = V.loud; H.timb[H.i] = V.w; H.i = (H.i + 1) % HIST; }); });
  }

  drawVoice(sc, s, o, v, V, H) {
    const c = sc.begin(), w = sc.w, h = sc.h;
    const col = T.ink; // the window's area: this orchestra's ink
    const narrow = w < 820;
    // block geometry (x positions as fractions of width)
    const X = narrow
      ? { pitch: -1, mem: 0, mix: 0.6, wave: 0.72, filt: 0, att: 0, loc: 0 }
      : { pitch: 0, mem: 0.11, mix: 0.38, wave: 0.47, filt: 0.62, att: 0.77, loc: 0.9 };
    const bx = (k) => X[k] * w;
    const top = 26, bh = h - top - 16;
    text(c, `${fmtHz(V.freq)} Hz  ${noteName(V.freq)}  ${narrow ? 'word ' + V.word : 'K=' + V.K + ' harmonics'}`, 8, 10, T.ink);
    if (V.modSrc >= 0 && V.modDest) text(c, `← ${ON[V.modSrc >> 1]}${(V.modSrc & 1) + 1} modulates ${DESTS[V.modDest]} (${V.modDepth.toFixed(2)})`, narrow ? 200 : 260, 10, T.ink);

    // animated connectors
    const flow = (x1, x2, y, level) => {
      c.strokeStyle = alpha(col, 0.25 + 0.75 * Math.min(1, level));
      c.lineWidth = 2;
      c.setLineDash([4, 6]);
      c.lineDashOffset = -this.t * 1.5;
      c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke();
      c.setLineDash([]);
    };
    const level = Math.min(1, V.level * 8);

    // 1. pitch word (hidden on narrow screens; the header line gives Hz and note)
    if (!narrow) {
      const x = bx('pitch') + 8;
      head(c, 'Pitch word', x, top + 6);
      bitsOf(V.word, 7).forEach((b, i) => lamp(c, x + i * 11, top + 18, 10, b, col, false, i < 3 ? 'grey' : 'solid'));
      text(c, `${V.word} / ${V.edo}`, x, top + 42, T.ink);
      text(c, `= ${(V.word / V.edo).toFixed(3)} V`, x, top + 56, faint(0.8));
      text(c, 'macro | micro', x, top + 72, faint());
      head(c, 'Exp converter', x, top + 100);
      text(c, `20 Hz · 2^V`, x, top + 114, faint(0.8));
      head(c, 'Counter', x, top + 140);
      const cx = x + 30, cy = top + 180, R = 22;
      c.strokeStyle = faint(0.5); c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
      const a = -Math.PI / 2 + (V.phase / 32) * Math.PI * 2;
      c.fillStyle = col; c.beginPath(); c.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 3.5, 0, Math.PI * 2); c.fill();
      text(c, `${Math.floor(V.phase)}`, cx, cy, T.ink, 'center');
    }
    // 2. memories A and B
    const memW = (bx('mix') - bx('mem')) - 24;
    const memH = (bh - 30) / 2;
    const drawMem = (mem, y, writing, label, inverted, which) => {
      const x = bx('mem') + 8;
      text(c, label, x, y - 8, writing ? T.act : T.ink);
      const bw = memW / 32;
      const scan = Math.floor(V.phase);
      for (let i = 0; i < 32; i++) {
        const val = DAC_TABLE[mem[i]];
        const hh = val * (memH - 4);
        c.fillStyle = i === scan ? col : fill(c, writing ? 'hatch' : 'grey', writing ? T.act : col);
        if (inverted) c.fillRect(x + i * bw, y, bw - 1, hh);
        else c.fillRect(x + i * bw, y + memH - 4 - hh, bw - 1, hh);
      }
      c.strokeStyle = writing ? T.act : faint(0.4); c.lineWidth = writing ? 2 : 1; if (writing) c.setLineDash([4, 3]);
      c.strokeRect(x - 2.5, y - 2.5, memW + 4, memH); c.setLineDash([]);
      sc.hit(x, y, memW, memH - 4, (lx, ly) => {
        const i = Math.max(0, Math.min(31, Math.floor(lx / bw)));
        const frac = inverted ? ly / (memH - 4) : 1 - ly / (memH - 4);
        let n = 0, best = 9;
        for (let k = 0; k < 16; k++) { const d = Math.abs(DAC_TABLE[k] - frac); if (d < best) { best = d; n = k; } }
        const data = Array.from(mem); data[i] = n;
        this.app.send({ type: 'mem', vi: o * 2 + v, which, data });
      }, true, { tip: `Memory ${which}: drag to draw a waveshape (32 steps of 4 bits)` });
    };
    drawMem(V.memA, top + 12, V.writingA, `MEMORY A  32×4  ${V.writingA ? 'WRITING' : ''}  writes ${V.writesA}`, false, 'A');
    drawMem(V.memB, top + 30 + memH, V.writingB, `MEMORY B (DAC inverted)  ${V.writingB ? (V.mode >= 2 ? 'WRITE-THROUGH' : 'WRITING') : ''}  writes ${V.writesB}`, true, 'B');
    if (!narrow) flow(bx('pitch') + 90, bx('mem') + 4, top + 180, 1);

    // 3. mixer gauge
    {
      const x = bx('mix') + 4, gw = 22, y0 = top + 12, gh = bh - 30;
      head(c, 'Mixer', x, top + 2);
      const vy = (volts) => y0 + gh - (volts / 10) * gh;
      c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(x + 0.5, y0 + 0.5, gw - 1, gh - 1);
      // write windows depend on mode
      const winA = V.mode === 0 || V.mode === 2, winB = V.mode === 0;
      c.fillStyle = winA ? fill(c, 'hatch', T.act) : faint(0.12); c.fillRect(x + 1, vy(1), gw - 2, vy(0) - vy(1) - 1);
      c.fillStyle = winB ? fill(c, 'hatch', T.act) : faint(0.12); c.fillRect(x + 1, vy(10) + 1, gw - 2, vy(9) - vy(10) - 1);
      const wv = Math.max(0, Math.min(10, V.w));
      c.fillStyle = col; c.fillRect(x - 3, vy(wv) - 2, gw + 6, 4);
      text(c, `${V.w.toFixed(2)} V`, x + gw + 4, vy(wv), T.ink);
      text(c, '9', x + gw + 4, vy(9), faint()); text(c, '1', x + gw + 4, vy(1), faint());
      text(c, `A ${(V.g * 100).toFixed(0)}%`, x, y0 + gh + 8, faint(0.8));
      text(c, `C1C2 ${MODE_LABEL[V.mode].slice(0, 2)}`, x, y0 + gh + 22, faint());
      // timbre history (a sparkline left of the gauge)
      c.strokeStyle = faint(0.4); c.lineWidth = 1; c.beginPath();
      for (let k = 0; k < HIST; k++) {
        const val = H.timb[(H.i + k) % HIST];
        const px = x - 2 - (HIST - k) * 0.18, py = vy(Math.max(0, Math.min(10, val)));
        if (k === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.stroke();
    }
    flow(bx('mem') + memW + 10, bx('mix') + 2, top + 12 + memH, level);

    // 4. waveshape: mixed staircase and smoothed cycle
    const wx = bx('wave') + 8, ww = (narrow ? w - wx - 8 : bx('filt') - wx - 14), wy = top + 14, wh = bh - 34;
    head(c, 'Mixed + smoothed', wx, top + 2);
    c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(wx + 0.5, wy + 0.5, ww, wh);
    {
      const pts = new Float32Array(32);
      for (let i = 0; i < 32; i++) pts[i] = V.g * (DAC_TABLE[V.memA[i]] - 0.5) - (1 - V.g) * (DAC_TABLE[V.memB[i]] - 0.5);
      // staircase
      c.strokeStyle = faint(0.5); c.lineWidth = 1; c.beginPath();
      for (let i = 0; i < 32; i++) {
        const y = wy + wh / 2 - pts[i] * wh * 0.9;
        c.lineTo(wx + (i / 32) * ww, y); c.lineTo(wx + ((i + 1) / 32) * ww, y);
      }
      c.stroke();
      // smoothed: 2-pole LP at fc/f, simulated over 3 cycles, draw the last
      const ratio = V.fc / Math.max(V.freq, 1);
      const N = 256, gg = Math.tan(Math.PI * Math.min(0.45, ratio / N));
      let ic1 = 0, ic2 = 0; const k = 1.4142;
      const out = new Float32Array(N);
      for (let cyc = 0; cyc < 4; cyc++) for (let n = 0; n < N; n++) {
        const x = pts[Math.floor((n / N) * 32)];
        const a1 = 1 / (1 + gg * (gg + k)), a2 = gg * a1, a3 = gg * a2;
        const v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
        out[n] = v2;
      }
      c.strokeStyle = col; c.lineWidth = 2; c.beginPath();
      for (let n = 0; n < N; n++) c.lineTo(wx + (n / N) * ww, wy + wh / 2 - out[n] * wh * 0.9);
      c.stroke();
      text(c, `corner ${fmtHz(V.fc)} Hz = ${ratio.toFixed(1)} × f`, wx, wy + wh + 10, faint(0.8));
    }
    flow(bx('mix') + 60, wx - 2, top + 14 + wh / 2, level);
    if (narrow) return;

    // 5. smoother response
    {
      const x = bx('filt') + 6, fw = bx('att') - x - 16, y0 = top + 14, fh = bh - 34;
      head(c, 'Smoother |H(f)|', x, top + 2);
      c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(x + 0.5, y0 + 0.5, fw, fh);
      const fx = (f) => x + (Math.log2(f / 20) / 10) * fw;
      // harmonics of the voice
      for (let k = 1; k <= 40; k++) {
        const f = V.freq * k; if (f > 20000) break;
        c.strokeStyle = k === 1 ? faint(0.5) : faint(0.15); c.lineWidth = 1;
        c.beginPath(); c.moveTo(fx(f), y0); c.lineTo(fx(f), y0 + fh); c.stroke();
      }
      c.strokeStyle = col; c.lineWidth = 2; c.beginPath();
      for (let i = 0; i <= 80; i++) {
        const f = 20 * Math.pow(2, (i / 80) * 10);
        const r = f / V.fc;
        const mag = 1 / Math.sqrt(1 + r ** 4); // 2-pole Butterworth
        const db = Math.max(-60, 20 * Math.log10(mag));
        c.lineTo(fx(f), y0 + (-db / 60) * fh);
      }
      c.stroke();
      text(c, '20', x, y0 + fh + 10, faint()); text(c, '20k', x + fw, y0 + fh + 10, faint(), 'right');
    }
    flow(wx + ww + 2, bx('filt') + 4, top + 14 + (bh - 34) / 2, level);

    // 6. attenuator with envelope history
    {
      const x = bx('att') + 4, aw = bx('loc') - x - 14, y0 = top + 14, ah = bh - 34;
      head(c, 'Attenuator 50 dB', x, top + 2);
      c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(x + 0.5, y0 + 0.5, aw, ah);
      c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath();
      for (let k = 0; k < HIST; k++) {
        const val = H.loud[(H.i + k) % HIST];
        c.lineTo(x + (k / (HIST - 1)) * aw, y0 + ah - (Math.min(10, val) / 10) * ah);
      }
      c.stroke();
      c.strokeStyle = faint(0.5); c.lineWidth = 1; c.setLineDash([2, 3]);
      const ty = y0 + ah - (V.loudTarget / 10) * ah; c.beginPath(); c.moveTo(x, ty); c.lineTo(x + aw, ty); c.stroke(); c.setLineDash([]);
      const db = V.gain > 1e-4 ? (20 * Math.log10(V.gain)).toFixed(1) + ' dB' : V.loud < 0.03 ? 'squelch' : 'rest';
      text(c, `${V.loud.toFixed(2)} V  ${db}`, x, y0 + ah + 10, faint(0.8));
    }
    flow(bx('filt') + (bx('att') - bx('filt')) - 10, bx('att') + 2, top + 14 + (bh - 34) / 2, level);

    // 7. locator
    {
      const x = bx('loc') + 4, lw = Math.min(w - x - 10, 90), y0 = top + 30;
      head(c, 'Locator', x, top + 2);
      c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(x + 0.5, y0 + 0.5, lw, lw);
      text(c, 'F', x + lw / 2, y0 - 7, faint(), 'center'); text(c, 'B', x + lw / 2, y0 + lw + 8, faint(), 'center');
      const g = V.gains; // FL FR RL RR
      const px = x + (g[1] + g[3]) * lw, py = y0 + (g[2] + g[3]) * lw;
      c.fillStyle = col;
      c.beginPath(); c.arc(px, py, 3 + 6 * level, 0, Math.PI * 2); c.fill();
      c.strokeStyle = T.ink; c.beginPath(); c.moveTo(px - 8, py); c.lineTo(px + 8, py); c.moveTo(px, py - 8); c.lineTo(px, py + 8); c.stroke();
      sc.hit(x, y0, lw, lw, (lx, ly) => {
        this.app.send({ type: 'set', path: `orch.${o}.voices.${v}.lr`, value: 1 + 8 * Math.max(0, Math.min(1, lx / lw)) });
        this.app.send({ type: 'set', path: `orch.${o}.voices.${v}.fb`, value: 1 + 8 * Math.max(0, Math.min(1, ly / lw)) });
      }, true, { tip: 'Drag to place the voice between the four studio loudspeakers' });
      text(c, s.outMode === 'concert' ? '(concert: gates)' : 'quad studio', x, y0 + lw + 22, faint());
    }
  }
}
