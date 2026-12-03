import { el, tag, mwin, Scene, T, ON, AREAS, faint, fill, lamp, mark, text, head, fmtHz, noteName, bitsOf } from './common.js';

const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
const REG = [3, 4, 5, 3, 4, 5];

// SUPERVISOR zoom: the whole machine. Clock hierarchy and slaving (Fig. 2), the supervisor
// register, voices and percussion at a glance, and the 24-loudspeaker distribution (Ch. VI).
export class SupervisorView {
  constructor(root, app) {
    this.app = app;
    this.flash = [0, 0, 0, 0];
    this.macroFlash = [0, 0, 0, 0];
    root.append(el('p', { class: 'hint' },
      'Clocks may be slaved only to lower-numbered clocks ', tag('auth', 'Fig. 2'), '; slaving is a phase reset on the master\'s tick ', tag('recon'),
      '. Click an arc to slave by hand; AUTO lets the supervisor register decide ', tag('recon'), '. The ring shows each orchestra\'s 24 audio gates ', tag('auth', 'Ch. VI'), ' rendered to stereo ', tag('approx'), '.'));
    const split = el('div', { class: 'split' });
    const machine = mwin('THE WHOLE MACHINE', { flush: true, extra: 'click a voice to hear its chain' });
    this.extra = machine.extraEl;
    this.scene = new Scene(machine.body, 440, { label: 'Clock hierarchy, voices, supervisor register and loudspeaker ring' });
    const side = el('div', { class: 'side' });
    split.append(machine.win, side);
    root.append(split);

    const sup = mwin(['SUPERVISOR ', tag('recon', 'p.13: function documented, logic not')]);
    this.autoBtn = el('button', { title: 'AUTO: the supervisor register decides which clocks are slaved. Off: click the arcs.', onclick: () => app.send({ type: 'set', path: 'supervisor.auto', value: !this.auto }) }, 'AUTO');
    this.divInput = el('input', { type: 'range', min: 1, max: 64, step: 1, value: 16, 'aria-label': 'supervisor clock divider', title: 'The supervisor register steps on every Nth tick of clock A',
      oninput: (e) => app.send({ type: 'set', path: 'supervisor.div', value: +e.target.value }) });
    this.divVal = el('span', { class: 'fine' }, '16');
    sup.body.append(el('div', { class: 'row' }, this.autoBtn, el('label', {}, 'clock A ÷ ', this.divInput, this.divVal)),
      el('p', { class: 'hint' }, 'In AUTO the low six bits of an 8-bit feedback register are the slaving matrix; it steps on every Nth tick of clock A.'));
    side.append(sup.win);

    const strips = mwin('ORCHESTRAS');
    this.stripInputs = [];
    for (let o = 0; o < 4; o++) {
      const mute = el('input', { type: 'checkbox', 'aria-label': `orchestra ${ON[o]} on`, onchange: (e) => app.send({ type: 'set', path: `orch.${o}.mute`, value: !e.target.checked }) });
      const lvl = el('input', { type: 'range', min: 0, max: 1.5, step: 0.01, 'aria-label': `orchestra ${ON[o]} level`, oninput: (e) => app.send({ type: 'set', path: `orch.${o}.level`, value: +e.target.value }) });
      this.stripInputs.push({ mute, lvl });
      strips.body.append(el('div', { class: 'row strip', 'data-area': AREAS[o] }, el('b', { class: 'oname' }, ON[o]), el('label', {}, mute, 'on'), el('label', {}, 'level ', lvl),
        el('button', { title: `Show orchestra ${ON[o]} on the time-shared panel`, onclick: () => { app.setOrchestra(o); app.setZoom('panel'); } }, 'PANEL')));
    }
    side.append(strips.win);
  }

  render(s) {
    const sc = this.scene, c = sc.begin(), w = sc.w, h = sc.h;
    this.auto = s.supervisor.auto;
    this.autoBtn.classList.toggle('on', this.auto);
    if (document.activeElement !== this.divInput) this.divInput.value = s.supervisor.div;
    this.divVal.textContent = s.supervisor.div;
    s.orch.forEach((O, o) => {
      const si = this.stripInputs[o];
      si.mute.checked = !O.mute;
      if (document.activeElement !== si.lvl) si.lvl.value = O.level;
      if (O.ticked) this.flash[o] = 1;
      if (O.macroTicked) this.macroFlash[o] = 1;
    });

    const wide = w > 640;
    const ringR = Math.min(h * 0.34, w * 0.19);
    const hierW = wide ? w - ringR * 2 - 70 : w;
    const nodeY = 150, xs = [0, 1, 2, 3].map((o) => 56 + (o * (hierW - 112)) / 3);
    head(c, 'Clock hierarchy', 10, 14);
    PAIRS.forEach(([a, b], i) => {
      const on = s.supervisor.slaved[i];
      const x1 = xs[a], x2 = xs[b], mid = (x1 + x2) / 2;
      const lift = 24 + (b - a) * 26;
      c.strokeStyle = on ? T.orch[a] : faint(0.35);
      c.lineWidth = on ? 3 : 1;
      if (!on) c.setLineDash([3, 3]);
      c.beginPath();
      c.moveTo(x1, nodeY - 30);
      c.bezierCurveTo(x1, nodeY - 30 - lift, x2, nodeY - 30 - lift, x2, nodeY - 30);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = c.strokeStyle;
      c.beginPath(); c.moveTo(x2, nodeY - 28); c.lineTo(x2 - 5, nodeY - 38); c.lineTo(x2 + 5, nodeY - 38); c.fill();
      const ly = nodeY - 30 - lift * 0.75;
      c.fillStyle = on ? T.ink : T.paper; c.fillRect(mid - 18, ly - 15, 36, 16);
      c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(mid - 17.5, ly - 14.5, 35, 15);
      text(c, `${ON[a]}→${ON[b]}`, mid, ly - 6, on ? T.paper : T.ink, 'center');
      sc.hit(mid - 22, ly - 16, 44, 22, () => {
        if (this.auto) return;
        const man = s.supervisor.manual.slice();
        man[i] = man[i] ? 0 : 1;
        this.app.send({ type: 'set', path: 'supervisor.manual', value: man });
      }, false, { tip: this.auto ? `${ON[a]}→${ON[b]}: the supervisor register decides (turn AUTO off to slave by hand)` : `Click: slave clock ${ON[b]} to clock ${ON[a]} (or release it)` });
    });
    s.orch.forEach((O, o) => {
      const x = xs[o], col = T.orch[o];
      const f = this.flash[o];
      // the clock: a framed box, inverted on its tick
      const lit = f > 0.5;
      c.fillStyle = lit ? col : T.paper; c.fillRect(x - 30, nodeY - 26, 60, 52);
      c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(x - 29, nodeY - 25, 58, 50);
      mark(c, o, x - 18, nodeY - 12, 5, lit ? T.paper : col);
      text(c, ON[o], x + 4, nodeY - 10, lit ? T.paper : O.mute ? faint() : T.ink, 'center', '24px VT323');
      text(c, `${fmtHz(O.clock.rate)} Hz`, x, nodeY + 12, lit ? T.paper : faint(0.75), 'center');
      sc.hit(x - 30, nodeY - 26, 60, 52, () => { this.app.setOrchestra(o); this.app.setZoom('panel'); }, false, { tip: `Clock ${ON[o]}: ${fmtHz(O.clock.rate)} Hz. Click for orchestra ${ON[o]}'s panel.` });
      // macro register
      bitsOf(O.macro.state, 8).forEach((b, i) => lamp(c, x - 36 + i * 9, nodeY + 36, 8, b, col, this.macroFlash[o] > 0.5));
      text(c, 'macro', x, nodeY + 54, faint(), 'center');
      // voices
      O.voices.forEach((v, i) => {
        const vy = nodeY + 66 + i * 36;
        const resting = O.vstate[i].resting;
        const lvl = Math.min(1, v.level * 6);
        c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(x - 43.5, vy + 0.5, 87, 31);
        c.fillStyle = col; c.fillRect(x - 43, vy + 28, 86 * lvl, 3);
        text(c, `${ON[o]}${i + 1} ${resting ? 'rest' : noteName(v.freq)}`, x - 40, vy + 8, resting ? faint() : T.ink);
        text(c, `${v.edo}edo  ${['00', '01', '10', '11'][v.mode]}`, x - 40, vy + 20, faint());
        sc.hit(x - 44, vy, 88, 32, () => { this.app.setOrchestra(o); this.app.setZoom('sound'); }, false, { tip: `Voice ${ON[o]}${i + 1}. Click to see its signal chain.` });
      });
      // percussion
      if (O.perc) {
        const py = nodeY + 144;
        O.perc.active.forEach((a, k) => lamp(c, x - 40 + (k % 8) * 10, py + Math.floor(k / 8) * 10, 8, a, col, false));
        text(c, O.perc.enabled ? 'percussion' : 'percussion off', x, py + 28, faint(), 'center');
      }
      this.flash[o] *= 0.85; this.macroFlash[o] *= 0.85;
    });
    // supervisor register
    const ry = h - 40;
    head(c, 'Supervisor register', 10, ry - 14);
    bitsOf(s.supervisor.state, 8).forEach((b, i) => {
      const bit = 7 - i;
      lamp(c, 10 + i * 22, ry, 16, b, T.ink, s.supervisor.ticked, bit < 6 ? 'solid' : 'grey');
      if (bit < 6) text(c, `${ON[PAIRS[bit][0]]}${ON[PAIRS[bit][1]]}`, 18 + i * 22, ry + 26, faint(), 'center');
    });
    text(c, s.supervisor.auto ? 'AUTO: the register drives slaving' : 'MANUAL: click the arcs', 190, ry + 8, s.supervisor.auto ? T.ink : faint(0.75));

    if (!wide) { this.extra.textContent = 'widen the window for the loudspeaker ring'; return; }
    this.extra.textContent = 'click a voice to see its chain';
    this.drawRing(c, s, w - ringR - 34, h / 2 + 6, ringR);
  }

  drawRing(c, s, cx, cy, R) {
    const concert = s.outMode === 'concert';
    head(c, concert ? '24 loudspeakers (concert)' : '24 loudspeakers (inactive: quad)', cx, cy - R - 30, concert ? T.ink : faint(), 'center');
    let k = 0;
    REG.forEach((L, r) => {
      const a0 = angle(k) - Math.PI / 24, a1 = angle(k + L - 1) + Math.PI / 24;
      c.strokeStyle = faint(0.5); c.lineWidth = 1;
      c.beginPath(); c.arc(cx, cy, R + 12, a0 + 0.02, a1 - 0.02); c.stroke();
      text(c, `R${r + 1}`, cx + Math.cos((a0 + a1) / 2) * (R + 22), cy + Math.sin((a0 + a1) / 2) * (R + 22), faint(), 'center');
      k += L;
    });
    for (let i = 0; i < 24; i++) {
      const a = angle(i);
      const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
      c.fillStyle = T.paper; c.fillRect(x - 6, y - 6, 12, 12);
      c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(x - 5.5, y - 5.5, 11, 11);
      s.orch.forEach((O, o) => {
        const lv = O.dist.levels[i];
        if (lv < 0.05) return;
        const rr = R - 18 - o * 12;
        const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        if (concert) mark(c, o, px, py, 1.5 + 3.5 * lv, T.orch[o]);
        else { c.fillStyle = fill(c, 'grey', T.orch[o]); c.beginPath(); c.arc(px, py, 1.5 + 3.5 * lv, 0, Math.PI * 2); c.fill(); }
      });
    }
    c.strokeStyle = T.ink; c.lineWidth = 1;
    c.beginPath(); c.arc(cx, cy, 6, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(cx, cy - 6); c.lineTo(cx, cy - 12); c.stroke();
    text(c, 'front', cx, cy - R + 26, faint(), 'center');
  }
}

const angle = (i) => -Math.PI / 2 + (i * Math.PI * 2) / 24;
