import { PRESETS, buildPreset } from './engine/presets.js';
import { parseMidi, ccCommands, keyToNote, orchestraFor } from './engine/midi.js';
import { SupervisorView } from './ui/supervisor.js';
import { PanelView } from './ui/panel.js';
import { SequenceView } from './ui/sequence.js';
import { SoundView } from './ui/sound.js';
import { OC, storage } from './ui/common.js';

const $ = (s) => document.querySelector(s);
const ZOOMS = ['supervisor', 'panel', 'sequence', 'sound'];
const store = storage();

const app = {
  ctx: null, node: null, snap: null, init: null, patchCache: null,
  o: 0, zoom: 'supervisor', octave: 0, held: new Map(),
  send(cmd) { if (this.node) this.node.port.postMessage(cmd); },
  refreshPatch() { clearTimeout(this._rp); this._rp = setTimeout(() => this.send({ type: 'save', purpose: 'cache' }), 60); },
  setOrchestra(o) {
    this.o = (o + 4) % 4;
    document.querySelectorAll('#orchsel button').forEach((b) => b.classList.toggle('on', +b.dataset.o === this.o));
    remember('o', this.o);
  },
  setZoom(z) {
    this.zoom = z;
    document.querySelectorAll('#zoom button').forEach((b) => b.classList.toggle('on', b.dataset.zoom === z));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === `view-${z}`));
    remember('zoom', z);
  },
};
window.salmar = app; // for debugging and the browser smoke test

function remember(k, v) { try { if (store) store.setItem(`salmar.${k}`, JSON.stringify(v)); } catch { /* ignore */ } }
function recall(k, d) { try { const v = store && store.getItem(`salmar.${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } }

const views = {
  supervisor: new SupervisorView($('#view-supervisor'), app),
  panel: new PanelView($('#view-panel'), app),
  sequence: new SequenceView($('#view-sequence'), app),
  sound: new SoundView($('#view-sound'), app),
};

// ---- header controls ----------------------------------------------------------
const presetSel = $('#preset');
for (const p of PRESETS) presetSel.append(new Option(`${p.historical ? '' : '* '}${p.name}`, p.id));
presetSel.append(new Option('(loaded patch)', ''));
presetSel.addEventListener('change', () => { if (presetSel.value) app.send({ type: 'preset', id: presetSel.value }); });
$('#zoom').addEventListener('click', (e) => { const z = e.target.dataset.zoom; if (z) app.setZoom(z); });
$('#orchsel').addEventListener('click', (e) => { if (e.target.dataset.o) app.setOrchestra(+e.target.dataset.o); });
$('#outmode').addEventListener('change', (e) => app.send({ type: 'set', path: 'outMode', value: e.target.value }));
$('#master').addEventListener('input', (e) => app.send({ type: 'set', path: 'master', value: +e.target.value }));
$('#reverb').addEventListener('input', (e) => app.send({ type: 'set', path: 'reverbMix', value: +e.target.value }));
$('#save').addEventListener('click', () => app.send({ type: 'save', purpose: 'file' }));
$('#loadbtn').addEventListener('click', () => $('#loadfile').click());
$('#loadfile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try { loadPatch(JSON.parse(await f.text())); } catch (err) { status(`could not load: ${err.message}`); }
  e.target.value = '';
});
$('#store').addEventListener('click', () => app.send({ type: 'save', purpose: 'slot' }));
$('#slots').addEventListener('change', (e) => {
  const slots = recall('slots', {});
  if (slots[e.target.value]) loadPatch(slots[e.target.value]);
  e.target.value = '';
});
function refreshSlots() {
  const sel = $('#slots');
  sel.length = 1;
  for (const name of Object.keys(recall('slots', {}))) sel.append(new Option(name, name));
}
refreshSlots();
function loadPatch(patch) {
  if (!patch || patch.format !== 'salmar-patch') { status('not a Sal-Mar patch file'); return; }
  app.send({ type: 'load', patch });
  presetSel.value = '';
  status(`loaded "${patch.name}"`);
}

// extensions
const extBtn = $('#extbtn'), extPanel = $('#extpanel');
extBtn.addEventListener('click', () => {
  const on = !extBtn.classList.contains('on');
  app.send({ type: 'ext', on });
  extBtn.classList.toggle('on', on);
  extPanel.hidden = !on;
});
extPanel.querySelectorAll('[data-ext]').forEach((inp) => {
  inp.addEventListener(inp.type === 'checkbox' ? 'change' : 'input', () => {
    app.send({ type: 'extSet', key: inp.dataset.ext, value: inp.type === 'checkbox' ? inp.checked : +inp.value });
  });
});
const morphA = $('#morphA'), morphB = $('#morphB');
for (const p of PRESETS) { morphA.append(new Option(p.name, p.id)); morphB.append(new Option(p.name, p.id)); }
morphB.selectedIndex = 1;
const setMorph = () => {
  const sr = app.ctx ? app.ctx.sampleRate : 48000;
  app.send({ type: 'morphSet', a: buildPreset(morphA.value, sr), b: buildPreset(morphB.value, sr) });
};
morphA.addEventListener('change', setMorph); morphB.addEventListener('change', setMorph);
$('#morph').addEventListener('input', (e) => app.send({ type: 'morph', t: +e.target.value }));

// ---- keyboard -------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input[type=number], input[type=text], select') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { app.setOrchestra(app.o + (e.key === 'ArrowRight' ? 1 : -1)); e.preventDefault(); return; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const i = ZOOMS.indexOf(app.zoom) + (e.key === 'ArrowDown' ? 1 : -1);
    app.setZoom(ZOOMS[(i + 4) % 4]); e.preventDefault(); return;
  }
  if (e.key === '[') { app.octave = Math.max(-3, app.octave - 1); status(`octave ${app.octave}`); return; }
  if (e.key === ']') { app.octave = Math.min(3, app.octave + 1); status(`octave ${app.octave}`); return; }
  if (e.key === 'Escape') { app.send({ type: 'panic' }); status('panic: macro inputs cleared'); return; }
  if (e.repeat) return;
  const note = keyToNote(e.key, app.octave);
  if (note == null) return;
  if (e.target.matches('input[type=range]')) e.target.blur();
  app.held.set(e.key.toLowerCase(), { note, o: app.o });
  app.send({ type: 'noteOn', o: app.o, note, vel: 0.85 });
  e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  const h = app.held.get(e.key.toLowerCase());
  if (!h) return;
  app.held.delete(e.key.toLowerCase());
  app.send({ type: 'noteOff', o: h.o, note: h.note });
});

// ---- Web MIDI ---------------------------------------------------------------------
async function initMidi() {
  const st = $('#midistat');
  if (!navigator.requestMIDIAccess) { st.textContent = 'MIDI: unsupported'; return; }
  try {
    const access = await navigator.requestMIDIAccess();
    const bind = () => {
      let n = 0;
      for (const input of access.inputs.values()) { input.onmidimessage = onMidi; n++; }
      st.textContent = `MIDI: ${n} in`;
    };
    access.onstatechange = bind;
    bind();
  } catch {
    st.textContent = 'MIDI: blocked';
  }
}
function onMidi(ev) {
  const msg = parseMidi(ev.data);
  if (!msg) return;
  const o = orchestraFor(msg, app.o);
  if (msg.type === 'noteon') app.send({ type: 'noteOn', o, note: msg.note, vel: msg.vel });
  else if (msg.type === 'noteoff') app.send({ type: 'noteOff', o, note: msg.note });
  else if (msg.type === 'cc') {
    for (const cmd of ccCommands(msg, app.o)) {
      if (cmd[0] === 'field') app.send({ type: 'field', o: cmd[1], id: cmd[2], value: cmd[3] });
      else app.send({ type: 'set', path: cmd[0], value: cmd[1] });
    }
    app.refreshPatch();
  } else if (msg.type === 'bend') app.send({ type: 'set', path: `orch.${o}.keyTransV`, value: msg.value * (2 / 12) });
}

// ---- messages from the worklet --------------------------------------------------
function onMessage(e) {
  const d = e.data;
  if (d.type === 'snap') { app.snap = d.s; return; }
  if (d.type === 'init') {
    app.init = d;
    for (const v of Object.values(views)) if (v.onInit) v.onInit(d);
    presetSel.value = d.presetId || '';
    const p = PRESETS.find((x) => x.id === d.presetId);
    $('#desc').textContent = p ? `${p.name}: ${p.description}` : '';
    app.refreshPatch();
    return;
  }
  if (d.type === 'patch') {
    if (d.purpose === 'cache') { app.patchCache = d.patch; syncHeader(d.patch); return; }
    if (d.purpose === 'file') {
      const blob = new Blob([JSON.stringify(d.patch, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(d.patch.name || 'salmar').replace(/[^\w.-]+/g, '_')}.salmar.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return;
    }
    if (d.purpose === 'slot') {
      const name = prompt('Name for this stored patch:', d.patch.name || 'patch');
      if (!name) return;
      const slots = recall('slots', {});
      d.patch.name = name;
      slots[name] = d.patch;
      remember('slots', slots);
      refreshSlots();
      status(store ? `stored "${name}" in this browser` : 'browser storage unavailable: use Save instead');
    }
    return;
  }
  if (d.type === 'error') status(`engine: ${d.message}`);
}

function syncHeader(p) {
  const act = document.activeElement;
  if (act !== $('#master')) $('#master').value = p.master;
  if (act !== $('#reverb')) $('#reverb').value = p.reverbMix;
  $('#outmode').value = p.outMode;
  const ext = p.extensions;
  extBtn.classList.toggle('on', !!ext);
  extPanel.hidden = !ext;
  if (ext) extPanel.querySelectorAll('[data-ext]').forEach((inp) => {
    if (inp === act) return;
    if (inp.type === 'checkbox') inp.checked = !!ext[inp.dataset.ext]; else inp.value = ext[inp.dataset.ext];
  });
}

let statusTimer;
function status(msg) {
  const d = $('#desc');
  const prev = d.dataset.prev ?? d.textContent;
  d.dataset.prev = prev;
  d.textContent = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { d.textContent = d.dataset.prev; delete d.dataset.prev; }, 2500);
}

// ---- render loop ------------------------------------------------------------------
const meter = $('#meter'), mctx = meter.getContext('2d');
function frame() {
  const s = app.snap;
  if (s) {
    try { views[app.zoom].render(s); } catch (err) { console.error(err); }
    drawMeter(s);
  }
  requestAnimationFrame(frame);
}
function drawMeter(s) {
  const w = meter.width, h = meter.height;
  mctx.fillStyle = '#000'; mctx.fillRect(0, 0, w, h);
  const bar = (v, y) => {
    const x = Math.min(1, v) * (w - 4);
    mctx.fillStyle = v > 0.98 ? '#ff5a36' : '#66ee88';
    mctx.fillRect(2, y, x, 5);
  };
  bar(s.meters.L, 3); bar(s.meters.R, 10);
  // scope
  mctx.strokeStyle = OC[app.o]; mctx.beginPath();
  for (let i = 0; i < 120; i++) mctx.lineTo(i, 22 - s.scope[i * 8] * 10);
  mctx.stroke();
}

// ---- power on -----------------------------------------------------------------------
async function powerOn() {
  const msg = $('#powermsg');
  try {
    if (!window.AudioWorkletNode) throw new Error('This browser does not support AudioWorklet.');
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule('worklet.js');
    const node = new AudioWorkletNode(ctx, 'salmar', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    node.port.onmessage = onMessage;
    node.connect(ctx.destination);
    await ctx.resume();
    app.ctx = ctx; app.node = node;
    $('#power').hidden = true;
    setInterval(() => app.send({ type: 'save', purpose: 'cache' }), 700);
    setMorph();
    initMidi();
  } catch (err) {
    msg.textContent = `Could not start audio: ${err.message}`;
  }
}
$('#poweron').addEventListener('click', powerOn);

app.setOrchestra(recall('o', 0));
app.setZoom(recall('zoom', 'supervisor'));
requestAnimationFrame(frame);
