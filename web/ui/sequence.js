import { el, tag, mwin, Scene, T, ON, AREAS, faint, fill, lamp, text, head, bitsOf } from './common.js';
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
    this.split = el('div', { class: 'split' });
    this.lanesWin = mwin('LANES', { flush: true, extra: 'click a lane to edit it; click a cell to set it' });
    this.scene = new Scene(this.lanesWin.body, 560, { label: 'sequence lanes: generators and recirculating memories' });
    const right = el('div', { class: 'side' });
    this.split.append(this.lanesWin.win, right);
    root.append(this.split);
    this.edWin = mwin('LANE');
    this.editor = this.edWin.body;
    right.append(this.edWin.win);
    const g = mwin('STATE GRAPH', { flush: true });
    this.graph = new Scene(g.body, 300, { label: 'state graph of the selected generator' });
    right.append(g.win);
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
    this.tapLamps = [0, 1, 2, 3].map((i) => el('button', { class: 'lamp', title: `Feedback select ${'ABCD'[i]}: include this stage in the XOR feedback (Fig. 33)`, 'aria-label': `feedback select ${'ABCD'[i]}`,
      onclick: () => { app.send({ type: 'set', path: this.path() + '.gen.taps', value: this.cur.taps ^ (8 >> i) }); } }));
    this.modeBtns = MODES.map((m, i) => el('button', { title: ['HOLD: the register keeps its word', 'RIGHT: shift right with feedback', 'LEFT: shift left with feedback', 'LOAD: take the parallel word'][i], onclick: () => app.send({ type: 'set', path: this.path() + '.gen.mode', value: i }) }, m));
    this.loadLamps = [0, 1, 2, 3].map((i) => el('button', { class: 'lamp', title: `Parallel load bit ${'ABCD'[i]}`, 'aria-label': `parallel load bit ${'ABCD'[i]}`,
      onclick: () => { const lw = this.loadWord ?? 0; app.send({ type: 'set', path: this.path() + '.gen.loadWord', value: lw ^ (8 >> i) }); app.refreshPatch(); } }));
    this.loadBtn = el('button', { onclick: () => {
      app.send({ type: 'laneLoad', o: app.o, v: this.sel.v, lane: this.sel.lane });
    }, title: 'Load the parallel word into the register now' }, 'LOAD');
    this.modIn = el('input', { type: 'number', min: 1, max: 16, 'aria-label': 'modulus', title: 'Modulus: how many of the 16 memory cells recirculate (p.90)', onchange: (e) => app.send({ type: 'set', path: this.path() + '.modulus', value: Math.max(1, Math.min(16, +e.target.value)) }) });
    this.liveBtn = el('button', { title: 'LIVE: the generator writes the memory. LOOP: the memory replays.', onclick: () => app.send({ type: 'set', path: this.path() + '.live', value: !this.cur.live }) }, 'LIVE');
    this.winChk = el('input', { type: 'checkbox', onchange: (e) => app.send({ type: 'set', path: this.path() + '.windowOn', value: e.target.checked }) });
    this.loIn = el('input', { type: 'number', min: 0, max: 15, 'aria-label': 'window lower bound', onchange: (e) => app.send({ type: 'set', path: this.path() + '.lo', value: +e.target.value & 15 }) });
    this.hiIn = el('input', { type: 'number', min: 0, max: 15, 'aria-label': 'window upper bound', onchange: (e) => app.send({ type: 'set', path: this.path() + '.hi', value: +e.target.value & 15 }) });
    ed.append(
      el('div', { class: 'row' }, el('label', {}, 'feedback select'), el('span', { class: 'lamps' }, this.tapLamps)),
      el('div', { class: 'row' }, el('span', { class: 'seg' }, this.modeBtns)),
      el('div', { class: 'row' }, el('label', {}, 'parallel load'), el('span', { class: 'lamps' }, this.loadLamps), this.loadBtn),
      el('div', { class: 'row' }, el('label', {}, 'modulus ', this.modIn), this.liveBtn),
      el('div', { class: 'row' }, el('label', { title: 'Window detector: words outside L to U are rejected and the output holds (Fig. 34)' }, this.winChk, 'window'), el('label', {}, 'L ', this.loIn), el('label', {}, 'U ', this.hiIn)),
      el('p', { class: 'hint' }, 'LIVE records the generator into the memory; LOOP replays it. Click a lane on the left to edit it here.'));
  }

  render(s) {
    const o = this.app.o, O = s.orch[o];
    if (this.areaFor !== o) { this.split.dataset.area = AREAS[o]; this.lanesWin.titleEl.textContent = `ORCHESTRA ${ON[o]} · LANES`; this.areaFor = o; }
    const sc = this.scene, c = sc.begin(), w = sc.w;
    const cellW = Math.max(10, Math.min(26, (w - 360) / 16));
    const memX = 196;
    let y = 10;
    const drawLane = (label, L, v, laneId, extra) => {
      const selected = this.sel.v === v && this.sel.lane === laneId;
      const rowH = 30;
      if (selected) { c.fillStyle = T.ink; c.fillRect(0, y - 2, memX - 56, rowH + 2); }
      text(c, label, 8, y + 8, selected ? T.paper : T.ink);
      text(c, `${MODES[L.mode]} ${L.taps.toString(2).padStart(4, '0')}`, 8, y + 21, selected ? T.paper : faint());
      sc.hit(0, y - 2, memX - 4, rowH + 4, () => { this.sel = { v, lane: laneId }; }, false, { tip: `${label}: click to edit this lane's generator` });
      // generator register
      bitsOf(L.state, 4).forEach((b, i) => lamp(c, memX - 50 + i * 10, y + 4, 9, b, T.ink, false));
      text(c, 'reg', memX - 50, y + 22, faint());
      // memory cells
      if (L.mem) {
        for (let i = 0; i < 16; i++) {
          const x = memX + i * cellW;
          const active = i < L.modulus;
          const val = L.mem[i] / 15;
          c.strokeStyle = active ? T.ink : faint(0.3); c.lineWidth = 1;
          c.strokeRect(x + 0.5, y + 0.5, cellW - 3, rowH - 5);
          c.fillStyle = !active ? faint(0.25) : i === L.addr ? T.ink : fill(c, 'grey', T.ink);
          c.fillRect(x + 1, y + 1 + (rowH - 6) * (1 - val), cellW - 4, (rowH - 6) * val);
          if (L.windowOn && active && (L.mem[i] < L.lo || L.mem[i] > L.hi)) {
            c.strokeStyle = T.act; c.lineWidth = 2; c.setLineDash([2, 2]); c.strokeRect(x - 0.5, y - 0.5, cellW - 1, rowH - 3); c.setLineDash([]);
          }
          sc.hit(x, y, cellW - 2, rowH - 4, (lx, ly) => {
            this.sel = { v, lane: laneId };
            const data = L.mem.slice();
            data[i] = Math.max(0, Math.min(15, Math.round((1 - ly / (rowH - 4)) * 15)));
            this.app.send({ type: 'laneMem', o, v, lane: laneId, data });
          }, false, { tip: `${label}, cell ${i}: ${L.mem[i]}${active ? '' : ' (beyond the modulus)'}. Click to set its value by height.` });
        }
        // modulus marker
        const mx = memX + L.modulus * cellW - 1;
        c.fillStyle = T.ink; c.fillRect(mx, y - 3, 2, rowH);
        text(c, L.live ? 'LIVE' : 'LOOP', memX + 16 * cellW + 6, y + 6, L.live ? T.ink : faint());
      }
      // output and window
      const ox = memX + 16 * cellW + 46;
      text(c, `→ ${L.out}`, ox, y + 6, L.rejected ? T.act : T.ink);
      if (L.windowOn) text(c, `[${L.lo}..${L.hi}]${L.rejected ? ' reject' : ''}`, ox, y + 20, L.rejected ? T.act : faint());
      if (extra) extra(ox + 64, y);
      y += rowH + 8;
    };
    head(c, `Orchestra ${ON[o]}`, 8, y + 4); y += 18;
    drawLane('tempo (duration)', O.tempoLane, -1, 'tempo');
    for (let v = 0; v < 2; v++) {
      const vs = O.vstate[v], voice = O.voices[v];
      head(c, `Voice ${ON[o]}${v + 1}`, 8, y + 4); text(c, `÷${vs.div}  rests below ${vs.rest}${vs.resting ? '  (resting)' : ''}`, 80, y + 4, faint(0.8)); y += 18;
      for (const [id, label] of LANES) {
        drawLane(label, O.lanes[v][id], v, id, id === 'pitch' ? (x, yy) => {
          // 7-bit pitch word composition
          bitsOf(vs.win, 3).forEach((b, i) => lamp(c, x + i * 9, yy + 2, 8, b, T.ink, false, 'grey'));
          bitsOf(voice.word & 15, 4).forEach((b, i) => lamp(c, x + 30 + i * 9, yy + 2, 8, b, T.ink, false));
          text(c, `= ${voice.word}`, x, yy + 20, faint(0.8));
        } : null);
      }
    }
    if (sc.height !== y + 6) sc.height = y + 6;

    // editor reflects the selected lane
    const L = this.laneData(s);
    this.cur = L;
    const lname = this.sel.lane === 'tempo' ? 'tempo' : `${ON[o]}${this.sel.v + 1} ${LANES.find((x) => x[0] === this.sel.lane)[1]}`;
    this.edWin.titleEl.textContent = `LANE ${lname.toUpperCase()}`;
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
      text(c, L.mode === 0 ? 'HOLD: the register keeps its word' : 'LOAD: the register takes the parallel word', w / 2, h / 2, faint(0.8), 'center');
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
      c.strokeStyle = inMine ? T.ink : faint(0.3);
      c.lineWidth = inMine ? 2 : 1;
      if (s === t) { c.beginPath(); c.arc(x1 + (x1 - cx) * 0.12, y1 + (y1 - cy) * 0.12, 7, 0, Math.PI * 2); c.stroke(); continue; }
      c.beginPath(); c.moveTo(x1, y1);
      c.quadraticCurveTo(cx + (x1 + x2 - 2 * cx) * 0.15, cy + (y1 + y2 - 2 * cy) * 0.15, x2, y2);
      c.stroke();
    }
    for (let s = 0; s < 16; s++) {
      const [x, y] = pos(s);
      const cur = s === L.state;
      const mine = g.cycleOf[s] === myCycle;
      c.fillStyle = cur ? T.ink : T.paper;
      c.beginPath(); c.arc(x, y, 11, 0, Math.PI * 2); c.fill();
      c.strokeStyle = mine || cur ? T.ink : faint(0.4); c.lineWidth = mine ? 2 : 1; c.stroke();
      text(c, s.toString(16).toUpperCase(), x, y + 1, cur ? T.paper : mine ? T.ink : faint(), 'center');
    }
    const lens = g.cycles.map((cy2) => cy2.length).sort((a, b) => b - a);
    text(c, `cycles: ${lens.join(' + ')}  ·  current period ${myCycle >= 0 ? g.cycles[myCycle].length : 0}`, 8, 12, faint(0.8));
  }
}
