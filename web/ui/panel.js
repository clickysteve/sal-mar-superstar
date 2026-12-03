import { el, tag, Scene, OC, ON, DIM, INK, FAINT, lamp, text, fmtHz, bitsOf } from './common.js';

// ORCHESTRA zoom: the time-shared touch-switch panel (thesis pp.10-12).
// One orchestra's switches are shown at a time; each field has a steering
// selector M (operator) / A (macro logic). In A, the lamps are rewritten by
// the macro generator and flicker as the logic drives them.
const GROUPS = [
  ['orchestra', (id) => !id.startsWith('v') && !id.startsWith('perc') && !id.startsWith('dist')],
  ['voice 1', (id) => id.startsWith('v0.')],
  ['voice 2', (id) => id.startsWith('v1.')],
  ['percussion and space', (id) => id.startsWith('perc') || id.startsWith('dist')],
];

export class PanelView {
  constructor(root, app) {
    this.app = app;
    this.root = root;
    this.wrap = el('div', { class: 'panel-wrap' });
    this.board = el('div', { class: 'switchboard', role: 'group', 'aria-label': 'touch-switch panel' });
    this.side = el('div', { class: 'side' });
    root.append(
      el('p', { class: 'hint' }, 'Time-shared panel ', tag('auth', 'thesis pp.10-12'), ' : the same switches serve all four orchestras through a multiplexer; pick the orchestra with A to D. ',
        'M = the operator sets the field, A = the macro generator rewrites it on its ticks ', tag('recon', 'docs/03 5.6'), '. Field layout ', tag('recon')),
      this.wrap,
    );
    this.wrap.append(this.board, this.side);
    this.buildSide();
    this.refs = null;
    this.builtFor = -1;
  }

  onInit() { this.builtFor = -1; }

  buildBoard(o) {
    const fields = this.app.init.fields[o];
    this.board.innerHTML = '';
    this.board.style.setProperty('--oc', OC[o]);
    this.refs = {};
    for (const [name, pred] of GROUPS) {
      const fs = fields.filter((f) => pred(f.id));
      if (!fs.length) continue;
      this.board.append(el('div', { class: 'fgroup' }, `${ON[o]} / ${name}`));
      for (const f of fs) {
        const lamps = [];
        const lampBox = el('span', { class: 'lamps' });
        for (let b = f.bits - 1; b >= 0; b--) {
          const btn = el('button', { class: 'lamp', title: `${f.label}: bit ${b}`, 'aria-label': `${f.label} bit ${b}`,
            onclick: () => {
              const cur = this.values[f.id] ?? 0;
              this.app.send({ type: 'field', o, id: f.id, value: cur ^ (1 << b) });
            } });
          lamps.push(btn);
          lampBox.append(btn);
        }
        const val = el('span', { class: 'val' }, '0');
        const steer = el('button', { class: 'steer', title: 'steering: M manual / A automatic (macro)', onclick: () => {
          const s = this.steers[f.id] === 'A' ? 'M' : 'A';
          this.app.send({ type: 'steer', o, id: f.id, s });
        } }, 'M');
        const row = el('div', { class: 'field' }, el('span', { class: 'lbl', title: f.label }, f.label.replace(/^V\d /, '')), lampBox, val, steer);
        this.board.append(row);
        this.refs[f.id] = { lamps, val, steer, row, bits: f.bits, last: -1, lastS: '' };
      }
    }
    this.values = {}; this.steers = {};
    this.builtFor = o;
  }

  buildSide() {
    const app = this.app;
    this.clockScene = null;
    const clockBox = el('div', { class: 'box' }, el('h3', {}, 'DURATION CLOCK / SUB-AUDIO WAVESHAPE ', tag('auth', 'p.15, Fig. 4'), ' rate law ', tag('recon')));
    this.side.append(clockBox);
    this.clockScene = new Scene(clockBox, 120);
    this.clockInfo = el('div', { class: 'row hint' });
    clockBox.append(this.clockInfo);
    const depth = (key, label, max) => el('label', {}, label, ' ', el('input', { type: 'range', min: key === 'loud' || key === 'mix' ? -max : 0, max, step: 0.01, value: 0, 'data-sub': key,
      oninput: (e) => app.send({ type: 'set', path: `orch.${app.o}.subDepth.${key}`, value: +e.target.value }) }));
    clockBox.append(el('div', { class: 'row' }, depth('pitch', 'gliss (oct)', 1), depth('loud', 'cresc (V)', 6)),
      el('div', { class: 'row' }, depth('mix', 'timbre (V)', 8), depth('filt', 'smoother (oct)', 3)),
      el('div', { class: 'row' }, el('label', {}, 'portamento ', el('input', { type: 'range', min: 0, max: 3, step: 0.01, value: 0.3, 'data-glide': 1,
        oninput: (e) => app.send({ type: 'set', path: `orch.${app.o}.clock.glide`, value: +e.target.value }) })),
      el('span', { class: 'hint' }, 'draw on the bars to edit the waveshape')));
    this.subInputs = clockBox.querySelectorAll('[data-sub]');
    this.glideInput = clockBox.querySelector('[data-glide]');

    const macroBox = el('div', { class: 'box' }, el('h3', {}, 'MACRO GENERATOR ', tag('recon', 'two cascaded 74194 stages')));
    this.macroScene = new Scene(macroBox, 64);
    this.side.append(macroBox);

    const orchBox = el('div', { class: 'box' }, el('h3', {}, 'ORCHESTRA'));
    const num = (path, label, min, max, step) => el('label', {}, label, ' ', el('input', { type: 'range', min, max, step, 'data-path': path,
      oninput: (e) => app.send({ type: 'set', path: `orch.${app.o}.${path}`, value: +e.target.value }) }));
    const chk = (path, label, t) => el('label', {}, el('input', { type: 'checkbox', 'data-path': path,
      onchange: (e) => app.send({ type: 'set', path: `orch.${app.o}.${path}`, value: e.target.checked }) }), ' ', label, ' ', t || '');
    orchBox.append(
      el('div', { class: 'row' }, num('transposeV', 'transpose (V)', -3, 3, 1 / 12), num('level', 'level', 0, 1.5, 0.01)),
      el('div', { class: 'row' }, num('send', 'spring send', 0, 1, 0.01), chk('mute', 'mute')),
      el('div', { class: 'row' }, chk('envSync', 'clock-synced envelopes', tag('inv', 'convenience, not documented')), chk('keyGate', 'key gate', tag('inv'))),
    );
    this.orchInputs = orchBox.querySelectorAll('[data-path]');
    this.side.append(orchBox);
  }

  render(s) {
    const o = this.app.o;
    if (this.builtFor !== o) this.buildBoard(o);
    const O = s.orch[o];
    // lamps
    for (const [id, v, st] of O.fields) {
      const r = this.refs[id];
      if (!r) continue;
      this.values[id] = v; this.steers[id] = st;
      if (r.last !== v) {
        const bits = bitsOf(v, r.bits);
        r.lamps.forEach((b, i) => b.classList.toggle('lit', !!bits[i]));
        r.val.textContent = v;
        r.last = v;
      }
      if (r.lastS !== st) {
        r.steer.textContent = st; r.steer.classList.toggle('auto', st === 'A'); r.row.classList.toggle('auto', st === 'A');
        r.lastS = st;
      }
    }
    // side inputs reflect the machine (unless being dragged)
    const active = document.activeElement;
    for (const inp of this.orchInputs) {
      if (inp === active) continue;
      const k = inp.dataset.path;
      const val = k === 'mute' ? O.mute : k === 'envSync' ? O.envSync : k === 'keyGate' ? !!O.keyGate : k === 'transposeV' ? O.transposeV : k === 'level' ? O.level : O[k];
      if (inp.type === 'checkbox') inp.checked = !!val; else if (val !== undefined) inp.value = val;
    }
    const patch = this.app.patchCache;
    if (patch && patch.orch && patch.orch[o]) {
      for (const inp of this.subInputs) if (inp !== active) inp.value = patch.orch[o].subDepth[inp.dataset.sub];
      if (this.glideInput !== active) this.glideInput.value = patch.orch[o].clock.glide;
      for (const inp of this.orchInputs) if (inp !== active && inp.dataset.path === 'send') inp.value = patch.orch[o].send;
    }
    this.drawClock(s, o);
    this.drawMacro(s, o);
  }

  drawClock(s, o) {
    const sc = this.clockScene, c = sc.begin(), w = sc.w, h = sc.h;
    const O = s.orch[o], mem = O.clock.mem;
    const bw = w / 32;
    for (let i = 0; i < 32; i++) {
      const v = mem[i] / 15;
      const cur = i === O.clock.addr;
      c.fillStyle = cur ? OC[o] : '#3a4250';
      c.fillRect(i * bw + 1, h - 14 - v * (h - 24), bw - 2, v * (h - 24) + 2);
    }
    // smoothed sub-audio output
    c.strokeStyle = INK; c.lineWidth = 1;
    const y = h - 14 - O.clock.sub * (h - 24);
    c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
    if (O.ticked) { c.fillStyle = OC[o]; c.fillRect(0, h - 8, w, 4); }
    text(c, `tick ${O.clock.ticks}`, 4, 8, DIM);
    sc.hit(0, 0, w, h - 12, (x, yy) => {
      const i = Math.max(0, Math.min(31, Math.floor(x / bw)));
      const v = Math.max(0, Math.min(15, Math.round(((h - 14 - yy) / (h - 24)) * 15)));
      const data = mem.slice(); data[i] = v;
      this.app.send({ type: 'clockMem', o, data });
    }, true);
    this.clockInfo.textContent = `rate ${fmtHz(O.clock.rate)} Hz (word ${O.clock.word}) · step ${O.clock.addr}/32 · sub ${(O.clock.sub * 10).toFixed(2)} V`;
  }

  drawMacro(s, o) {
    const sc = this.macroScene, c = sc.begin(), w = sc.w;
    const M = s.orch[o].macro;
    text(c, 'state', 4, 14);
    bitsOf(M.state, 8).forEach((b, i) => lamp(c, 52 + i * 18, 6, 14, b, OC[o], s.orch[o].macroTicked));
    text(c, `÷${M.div}  count ${M.count}`, 52 + 8 * 18 + 8, 14);
    const p = this.app.patchCache;
    const taps = p ? p.orch[o].macro.taps : 0;
    text(c, 'taps', 4, 40);
    bitsOf(taps, 8).forEach((b, i) => {
      lamp(c, 52 + i * 18, 32, 14, b, '#8a93a0', false);
      sc.hit(52 + i * 18, 32, 14, 14, () => {
        const nt = taps ^ (1 << (7 - i));
        this.app.send({ type: 'set', path: `orch.${o}.macro.taps`, value: nt });
        this.app.refreshPatch();
      });
    });
    text(c, 'A fields read rotations', 52 + 8 * 18 + 8, 40, FAINT);
    void w;
  }
}
