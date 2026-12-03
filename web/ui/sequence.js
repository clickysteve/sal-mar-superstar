import { el, tag, Scene, OC, ON, DIM, INK, FAINT, WARN, lamp, text, bitsOf } from './common.js';
import { stateGraph } from '../engine/fsr.js';

const MODES = ['HOLD', 'RIGHT', 'LEFT', 'LOAD'];
const LANES = [
  ['pitch', 'pitch (micro LSBs)'], ['rhythm', 'rhythm / rests'],
  ['loudA', 'loudness level'], ['loudR', 'loudness rate'],
  ['timbA', 'timbre level'], ['timbR', 'timbre rate'],
];

// SEQUENCE zoom: the micro layer. Every controlled parameter is a lane: a
// 16 x 4 recirculating memory with a programmable-modulus counter (p.90),
// fed LIVE by a 74194 feedback generator (Fig. 33) or LOOPing, with an
// optional window detector (Fig. 34). The state graph shows every sequence
// the selected generator can produce with its current feedback taps.
export class SequenceView {
  constructor(root, app) {
    this.app = app;
    this.sel = { v: 0, lane: 'pitch' };
    root.append(el('p', { class: 'hint' },
      'Feedback = XOR of (Q AND select) ', tag('auth', 'Fig. 33'), ' · recirculating memories with modulus counters ', tag('auth', 'p.90'),
      ' · one generator per lane ', tag('recon'), ' · window detector L ≤ X ≤ U ', tag('auth', 'Fig. 34'), ', rejected words hold ', tag('recon'),
      ' · pitch word = 3 macro MSBs + 4 micro LSBs ', tag('auth', 'pp.88-90')));
    const split = el('div', { class: 'split' });
    const left = el('div');
    this.scene = new Scene(left, 560);
    const right = el('div', { class: 'side' });
    split.append(left, right);
    root.append(split);
    this.editor = el('div', { class: 'box editor' });
    right.append(this.editor);
    const g = el('div', { class: 'box' }, el('h3', {}, 'STATE GRAPH OF THE SELECTED GENERATOR'));
    this.graph = new Scene(g, 300);
    right.append(g);
    this.buildEditor();
  }

  laneData(s) {
    const O = s.orch[this.app.o];
    if (this.sel.lane === 'tempo') return O.tempoLane;
    return O.lanes[this.sel.v][this.sel.lane];
  }

  path() {
    const o = this.app.o;
    if (this.sel.lane === 'tempo') return `orch.${o}.clock.lane`;
    return `orch.${o}.lanes.${this.sel.v}.${this.sel.lane}`;
  }

  buildEditor() {
    const app = this.app;
    const ed = this.editor;
    ed.innerHTML = '';
    this.title = el('h3', {}, '');
    this.tapLamps = [0, 1, 2, 3].map((i) => el('button', { class: 'lamp', title: `feedback select ${'ABCD'[i]}`,
      onclick: () => { app.send({ type: 'set', path: this.path() + '.gen.taps', value: this.cur.taps ^ (8 >> i) }); } }));
    this.modeBtns = MODES.map((m, i) => el('button', { onclick: () => app.send({ type: 'set', path: this.path() + '.gen.mode', value: i }) }, m));
    this.loadLamps = [0, 1, 2, 3].map((i) => el('button', { class: 'lamp', title: `parallel load bit ${'ABCD'[i]}`,
      onclick: () => { const lw = this.loadWord ?? 0; app.send({ type: 'set', path: this.path() + '.gen.loadWord', value: lw ^ (8 >> i) }); app.refreshPatch(); } }));
    this.loadBtn = el('button', { onclick: () => {
      app.send({ type: 'laneLoad', o: app.o, v: this.sel.v, lane: this.sel.lane });
    } }, 'LOAD');
    this.modIn = el('input', { type: 'number', min: 1, max: 16, onchange: (e) => app.send({ type: 'set', path: this.path() + '.modulus', value: Math.max(1, Math.min(16, +e.target.value)) }) });
    this.liveBtn = el('button', { onclick: () => app.send({ type: 'set', path: this.path() + '.live', value: !this.cur.live }) }, 'LIVE');
    this.winChk = el('input', { type: 'checkbox', onchange: (e) => app.send({ type: 'set', path: this.path() + '.windowOn', value: e.target.checked }) });
    this.loIn = el('input', { type: 'number', min: 0, max: 15, onchange: (e) => app.send({ type: 'set', path: this.path() + '.lo', value: +e.target.value & 15 }) });
    this.hiIn = el('input', { type: 'number', min: 0, max: 15, onchange: (e) => app.send({ type: 'set', path: this.path() + '.hi', value: +e.target.value & 15 }) });
    ed.append(this.title,
      el('div', { class: 'row' }, el('label', {}, 'feedback select'), el('span', { class: 'lamps' }, this.tapLamps)),
      el('div', { class: 'row' }, el('span', { class: 'seg' }, this.modeBtns)),
      el('div', { class: 'row' }, el('label', {}, 'parallel load'), el('span', { class: 'lamps' }, this.loadLamps), this.loadBtn),
      el('div', { class: 'row' }, el('label', {}, 'modulus ', this.modIn), this.liveBtn, el('span', { class: 'hint' }, 'LIVE records the generator, LOOP replays the memory')),
      el('div', { class: 'row' }, el('label', {}, this.winChk, ' window'), el('label', {}, 'L ', this.loIn), el('label', {}, 'U ', this.hiIn)),
      el('p', { class: 'hint' }, 'Click a lane on the left to select it; click a memory cell to set its value (height).'));
  }

  render(s) {
    const o = this.app.o, O = s.orch[o];
    const sc = this.scene, c = sc.begin(), w = sc.w;
    const cellW = Math.max(10, Math.min(26, (w - 360) / 16));
    const memX = 196;
    let y = 10;
    const drawLane = (label, L, v, laneId, extra) => {
      const selected = this.sel.v === v && this.sel.lane === laneId;
      const rowH = 30;
      if (selected) { c.fillStyle = '#20252d'; c.fillRect(0, y - 2, w, rowH + 4); }
      text(c, label, 8, y + 9, selected ? INK : DIM);
      text(c, `${MODES[L.mode]} ${L.taps.toString(2).padStart(4, '0')}`, 8, y + 22, FAINT);
      sc.hit(0, y - 2, memX - 4, rowH + 4, () => { this.sel = { v, lane: laneId }; });
      // generator register
      bitsOf(L.state, 4).forEach((b, i) => lamp(c, memX - 50 + i * 10, y + 4, 8, b, OC[o], false));
      text(c, 'reg', memX - 50, y + 22, FAINT);
      // memory cells
      if (L.mem) {
        for (let i = 0; i < 16; i++) {
          const x = memX + i * cellW;
          const active = i < L.modulus;
          const val = L.mem[i] / 15;
          c.fillStyle = active ? '#2b313b' : '#16191e';
          c.fillRect(x, y, cellW - 2, rowH - 4);
          c.fillStyle = active ? (i === L.addr ? OC[o] : '#6b7480') : '#2b313b';
          c.fillRect(x, y + (rowH - 4) * (1 - val), cellW - 2, (rowH - 4) * val);
          if (L.windowOn && active && (L.mem[i] < L.lo || L.mem[i] > L.hi)) {
            c.strokeStyle = WARN; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, cellW - 3, rowH - 5);
          }
          sc.hit(x, y, cellW - 2, rowH - 4, (lx, ly) => {
            this.sel = { v, lane: laneId };
            const data = L.mem.slice();
            data[i] = Math.max(0, Math.min(15, Math.round((1 - ly / (rowH - 4)) * 15)));
            this.app.send({ type: 'laneMem', o, v, lane: laneId, data });
          });
        }
        // modulus marker
        const mx = memX + L.modulus * cellW - 1;
        c.fillStyle = INK; c.fillRect(mx, y - 2, 2, rowH);
        text(c, L.live ? 'LIVE' : 'LOOP', memX + 16 * cellW + 6, y + 6, L.live ? OC[o] : DIM);
      }
      // output and window
      const ox = memX + 16 * cellW + 46;
      text(c, `→ ${L.out}`, ox, y + 6, L.rejected ? WARN : INK);
      if (L.windowOn) text(c, `[${L.lo}..${L.hi}]${L.rejected ? ' reject' : ''}`, ox, y + 20, L.rejected ? WARN : DIM);
      if (extra) extra(ox + 64, y);
      y += rowH + 8;
    };
    text(c, `ORCHESTRA ${ON[o]}`, 8, y + 4, OC[o]); y += 18;
    drawLane('tempo (duration)', O.tempoLane, -1, 'tempo');
    for (let v = 0; v < 2; v++) {
      const vs = O.vstate[v], voice = O.voices[v];
      text(c, `VOICE ${ON[o]}${v + 1}  ÷${vs.div}  rests below ${vs.rest}${vs.resting ? '  (resting)' : ''}`, 8, y + 4, DIM); y += 18;
      for (const [id, label] of LANES) {
        drawLane(label, O.lanes[v][id], v, id, id === 'pitch' ? (x, yy) => {
          // 7-bit pitch word composition
          bitsOf(vs.win, 3).forEach((b, i) => lamp(c, x + i * 9, yy + 2, 7, b, '#ffffff', false));
          bitsOf(voice.word & 15, 4).forEach((b, i) => lamp(c, x + 30 + i * 9, yy + 2, 7, b, OC[o], false));
          text(c, `= ${voice.word}`, x, yy + 20, DIM);
        } : null);
      }
    }
    if (sc.h !== y + 6) sc.height = y + 6;

    // editor reflects the selected lane
    const L = this.laneData(s);
    this.cur = L;
    const lname = this.sel.lane === 'tempo' ? 'tempo' : `${ON[o]}${this.sel.v + 1} ${LANES.find((x) => x[0] === this.sel.lane)[1]}`;
    this.title.textContent = `LANE ${lname}`;
    bitsOf(L.taps, 4).forEach((b, i) => this.tapLamps[i].classList.toggle('lit', !!b));
    this.modeBtns.forEach((b, i) => b.classList.toggle('on', i === L.mode));
    const p = this.app.patchCache;
    if (p) {
      const pj = this.sel.lane === 'tempo' ? p.orch[o].clock.lane : p.orch[o].lanes[this.sel.v][this.sel.lane];
      this.loadWord = pj.loadWord;
      bitsOf(pj.loadWord, 4).forEach((b, i) => this.loadLamps[i].classList.toggle('lit', !!b));
    }
    const act = document.activeElement;
    if (act !== this.modIn) this.modIn.value = L.modulus;
    this.liveBtn.textContent = L.live ? 'LIVE' : 'LOOP';
    this.liveBtn.classList.toggle('on', L.live);
    this.winChk.checked = !!L.windowOn;
    if (act !== this.loIn) this.loIn.value = L.lo;
    if (act !== this.hiIn) this.hiIn.value = L.hi;

    this.drawGraph(L, o);
  }

  drawGraph(L, o) {
    const sc = this.graph, c = sc.begin(), w = sc.w, h = sc.h;
    if (L.mode !== 1 && L.mode !== 2) {
      text(c, L.mode === 0 ? 'HOLD: the register keeps its word' : 'LOAD: the register takes the parallel word', w / 2, h / 2, DIM, 'center');
      return;
    }
    const g = stateGraph(L.taps, L.mode);
    const cx = w / 2, cy = h / 2 + 6, R = Math.min(w, h) * 0.38;
    const pos = (s) => {
      const a = -Math.PI / 2 + (s * Math.PI * 2) / 16;
      return [cx + Math.cos(a) * R, cy + Math.sin(a) * R];
    };
    const myCycle = g.fallsInto[L.state];
    // edges
    for (let s = 0; s < 16; s++) {
      const t = g.next[s];
      const [x1, y1] = pos(s), [x2, y2] = pos(t);
      const inMine = g.cycleOf[s] === myCycle && myCycle >= 0;
      c.strokeStyle = inMine ? OC[o] : '#3a414c';
      c.lineWidth = inMine ? 2 : 1;
      if (s === t) { c.beginPath(); c.arc(x1 + (x1 - cx) * 0.12, y1 + (y1 - cy) * 0.12, 7, 0, Math.PI * 2); c.stroke(); continue; }
      c.beginPath(); c.moveTo(x1, y1);
      c.quadraticCurveTo(cx + (x1 + x2 - 2 * cx) * 0.15, cy + (y1 + y2 - 2 * cy) * 0.15, x2, y2);
      c.stroke();
    }
    for (let s = 0; s < 16; s++) {
      const [x, y] = pos(s);
      const cur = s === L.state;
      c.fillStyle = cur ? OC[o] : g.cycleOf[s] === myCycle ? '#39414d' : '#1d2128';
      c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.fill();
      text(c, s.toString(16).toUpperCase(), x, y + 1, cur ? '#000' : INK, 'center');
    }
    const lens = g.cycles.map((cy2) => cy2.length).sort((a, b) => b - a);
    text(c, `cycles: ${lens.join(' + ')}  ·  current period ${myCycle >= 0 ? g.cycles[myCycle].length : 0}`, 8, 12, DIM);
  }
}
