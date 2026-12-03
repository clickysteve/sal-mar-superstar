import { el, tag, Scene, OC, ON, DIM, INK, FAINT, LINE, lamp, text, fmtHz, noteName, bitsOf } from './common.js';

const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
const REG = [3, 4, 5, 3, 4, 5];

// SUPERVISOR zoom: the whole machine. Clock hierarchy and slaving (Fig. 2),
// the supervisor register, voices and percussion at a glance, and the
// 24-loudspeaker distribution (Ch. VI).
export class SupervisorView {
  constructor(root, app) {
    this.app = app;
    this.flash = [0, 0, 0, 0];
    this.macroFlash = [0, 0, 0, 0];
    this.hits = new Array(32).fill(0);
    root.append(el('p', { class: 'hint' },
      'Clocks may be slaved only to lower-numbered clocks ', tag('auth', 'Fig. 2'), '; slaving = phase reset on the master\'s tick ', tag('recon'),
      '. Click an arc to slave by hand; AUTO lets the supervisor register decide ', tag('recon'), '. The ring shows each orchestra\'s 24 audio gates ', tag('auth', 'Ch. VI'), ' rendered to stereo ', tag('approx')));
    const split = el('div', { class: 'split' });
    const left = el('div');
    this.scene = new Scene(left, 440);
    const right = el('div', { class: 'side' });
    split.append(left, right);
    root.append(split);

    const sup = el('div', { class: 'box' }, el('h3', {}, 'SUPERVISOR CONTROL UNIT ', tag('recon', 'p.13: function documented, logic not')));
    this.autoBtn = el('button', { onclick: () => { app.send({ type: 'set', path: 'supervisor.auto', value: !this.auto }); } }, 'AUTO');
    const div = el('input', { type: 'range', min: 1, max: 64, step: 1, value: 16, oninput: (e) => app.send({ type: 'set', path: 'supervisor.div', value: +e.target.value }) });
    this.divInput = div;
    sup.append(el('div', { class: 'row' }, this.autoBtn, el('label', {}, 'clock A ÷ ', div)),
      el('p', { class: 'hint' }, 'In AUTO the low six bits of an 8-bit feedback register are the slaving matrix; it steps on every Nth tick of clock A.'));
    right.append(sup);

    const strips = el('div', { class: 'box' }, el('h3', {}, 'ORCHESTRAS'));
    this.stripInputs = [];
    for (let o = 0; o < 4; o++) {
      const mute = el('input', { type: 'checkbox', onchange: (e) => app.send({ type: 'set', path: `orch.${o}.mute`, value: !e.target.checked }) });
      const lvl = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, oninput: (e) => app.send({ type: 'set', path: `orch.${o}.level`, value: +e.target.value }) });
      this.stripInputs.push({ mute, lvl });
      strips.append(el('div', { class: 'row' }, el('b', { style: `color:${OC[o]}` }, ON[o]), el('label', {}, mute, ' on'), el('label', {}, 'level ', lvl),
        el('button', { onclick: () => { app.setOrchestra(o); app.setZoom('panel'); } }, 'panel')));
    }
    right.append(strips);
  }

  render(s) {
    const sc = this.scene, c = sc.begin(), w = sc.w, h = sc.h;
    this.auto = s.supervisor.auto;
    this.autoBtn.classList.toggle('on', this.auto);
    if (document.activeElement !== this.divInput) this.divInput.value = s.supervisor.div;
    s.orch.forEach((O, o) => {
      const si = this.stripInputs[o];
      si.mute.checked = !O.mute;
      if (document.activeElement !== si.lvl) si.lvl.value = O.level;
      if (O.ticked) this.flash[o] = 1;
      if (O.macroTicked) this.macroFlash[o] = 1;
    });

    const ringR = Math.min(h * 0.36, w * 0.2);
    const wide = w > 640;
    const hierW = wide ? w - ringR * 2 - 60 : w;
    // --- clock hierarchy
    const nodeY = 150, xs = [0, 1, 2, 3].map((o) => 56 + (o * (hierW - 112)) / 3);
    text(c, 'CLOCK HIERARCHY', 10, 14, DIM);
    PAIRS.forEach(([a, b], i) => {
      const on = s.supervisor.slaved[i];
      const x1 = xs[a], x2 = xs[b], mid = (x1 + x2) / 2, rad = (x2 - x1) / 2;
      const lift = 24 + (b - a) * 26;
      c.strokeStyle = on ? OC[a] : '#2f3540';
      c.lineWidth = on ? 3 : 1.5;
      c.beginPath();
      c.moveTo(x1, nodeY - 32);
      c.bezierCurveTo(x1, nodeY - 32 - lift, x2, nodeY - 32 - lift, x2, nodeY - 32);
      c.stroke();
      // arrowhead at the slave
      c.fillStyle = c.strokeStyle;
      c.beginPath(); c.moveTo(x2, nodeY - 30); c.lineTo(x2 - 5, nodeY - 40); c.lineTo(x2 + 5, nodeY - 40); c.fill();
      const ly = nodeY - 32 - lift * 0.75;
      text(c, `${ON[a]}→${ON[b]}`, mid, ly - 6, on ? INK : FAINT, 'center');
      sc.hit(mid - 22, ly - 16, 44, 22, () => {
        if (this.auto) return;
        const man = s.supervisor.manual.slice();
        man[i] = man[i] ? 0 : 1;
        this.app.send({ type: 'set', path: 'supervisor.manual', value: man });
      });
      void rad;
    });
    s.orch.forEach((O, o) => {
      const x = xs[o];
      const f = this.flash[o];
      c.strokeStyle = OC[o]; c.lineWidth = 2;
      c.fillStyle = `rgba(${hex(OC[o])},${0.08 + 0.5 * f})`;
      c.beginPath(); c.arc(x, nodeY, 30, 0, Math.PI * 2); c.fill(); c.stroke();
      if (f > 0.05) { c.strokeStyle = `rgba(${hex(OC[o])},${f})`; c.beginPath(); c.arc(x, nodeY, 30 + (1 - f) * 18, 0, Math.PI * 2); c.stroke(); }
      text(c, ON[o], x, nodeY - 4, O.mute ? FAINT : INK, 'center');
      text(c, `${fmtHz(O.clock.rate)} Hz`, x, nodeY + 10, DIM, 'center');
      // macro register
      bitsOf(O.macro.state, 8).forEach((b, i) => lamp(c, x - 36 + i * 9, nodeY + 40, 7, b, OC[o], this.macroFlash[o] > 0.5));
      text(c, 'macro', x, nodeY + 56, FAINT, 'center');
      // voices
      O.voices.forEach((v, i) => {
        const vy = nodeY + 72 + i * 36;
        const resting = O.vstate[i].resting;
        const lvl = Math.min(1, v.level * 6);
        c.fillStyle = '#1a1e24'; c.fillRect(x - 44, vy, 88, 32);
        c.fillStyle = `rgba(${hex(OC[o])},${0.25 + 0.75 * lvl})`;
        c.fillRect(x - 44, vy + 29, 88 * lvl, 3);
        text(c, `${ON[o]}${i + 1} ${resting ? 'rest' : noteName(v.freq)}`, x - 40, vy + 8, resting ? FAINT : INK);
        text(c, `${v.edo}edo  ${['00', '01', '10', '11'][v.mode]}`, x - 40, vy + 21, FAINT);
        sc.hit(x - 44, vy, 88, 32, () => { this.app.setOrchestra(o); this.app.setZoom('sound'); });
      });
      // percussion
      if (O.perc) {
        const py = nodeY + 150;
        O.perc.active.forEach((a, k) => lamp(c, x - 40 + (k % 8) * 10, py + Math.floor(k / 8) * 10, 8, a, OC[o], false));
        text(c, O.perc.enabled ? 'percussion' : 'percussion off', x, py + 28, FAINT, 'center');
      }
      this.flash[o] *= 0.85; this.macroFlash[o] *= 0.85;
    });
    // supervisor register
    const ry = h - 40;
    text(c, 'SUPERVISOR', 10, ry - 14, DIM);
    bitsOf(s.supervisor.state, 8).forEach((b, i) => {
      const bit = 7 - i;
      lamp(c, 10 + i * 22, ry, 16, b, bit < 6 ? INK : '#8a93a0', s.supervisor.ticked);
      if (bit < 6) text(c, `${ON[PAIRS[bit][0]]}${ON[PAIRS[bit][1]]}`, 18 + i * 22, ry + 26, FAINT, 'center');
    });
    text(c, s.supervisor.auto ? 'AUTO: register drives slaving' : 'MANUAL: click the arcs', 190, ry + 8, s.supervisor.auto ? INK : DIM);

    // --- speaker ring
    const cx = wide ? w - ringR - 30 : w / 2, cy = wide ? h / 2 : h - ringR - 20;
    if (!wide) return; // narrow screens: hierarchy only (ring needs width)
    this.drawRing(c, s, cx, cy, ringR);
  }

  drawRing(c, s, cx, cy, R) {
    const concert = s.outMode === 'concert';
    text(c, concert ? '24 SPEAKERS (concert mode)' : '24 SPEAKERS (inactive: studio quad)', cx, cy - R - 26, concert ? INK : FAINT, 'center');
    // register boundaries
    let k = 0;
    REG.forEach((L, r) => {
      const a0 = angle(k) - Math.PI / 24, a1 = angle(k + L - 1) + Math.PI / 24;
      c.strokeStyle = LINE; c.lineWidth = 1;
      c.beginPath(); c.arc(cx, cy, R + 12, a0 + 0.02, a1 - 0.02); c.stroke();
      text(c, `R${r + 1}`, cx + Math.cos((a0 + a1) / 2) * (R + 22), cy + Math.sin((a0 + a1) / 2) * (R + 22), FAINT, 'center');
      k += L;
    });
    for (let i = 0; i < 24; i++) {
      const a = angle(i);
      const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
      c.fillStyle = '#1c2027'; c.fillRect(x - 6, y - 6, 12, 12);
      s.orch.forEach((O, o) => {
        const lv = O.dist.levels[i];
        if (lv < 0.02) return;
        const rr = R - 18 - o * 12;
        c.fillStyle = `rgba(${hex(OC[o])},${(concert ? 1 : 0.35) * lv})`;
        c.beginPath(); c.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 5, 0, Math.PI * 2); c.fill();
      });
    }
    // listener
    c.strokeStyle = DIM; c.beginPath(); c.arc(cx, cy, 6, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(cx, cy - 6); c.lineTo(cx, cy - 12); c.stroke();
    text(c, 'front', cx, cy - R + 26, FAINT, 'center');
  }
}

const angle = (i) => -Math.PI / 2 + (i * Math.PI * 2) / 24;
function hex(h) {
  const n = parseInt(h.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
export { hex };
