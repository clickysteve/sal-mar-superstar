// Sal-Mar Superstar: the application shell. It connects the interface (menus, toolbar, the
// four views, dialogs) to the engine, which runs in an AudioWorklet behind the EngineHost
// adapter (host.js). Everything here is the Slop Factory's way of running an instrument:
// audio start and stop, MIDI input, keys, undo, files, palettes, interface size. The views
// and the engine decide what the machine is; nothing here changes how it sounds.
import workletUrl from './worklet.js?worker&url';
import RenderWorker from './render-worker.js?worker';
import { PRESETS, buildPreset } from './engine/presets.js';
import { parseMidi, ccCommands, keyToNote, orchestraFor } from './engine/midi.js';
import { applyPalette, paletteEditor, PALETTE_EDITOR_WIDTH } from '@slopfactory/core/palette';
import { SupervisorView } from './ui/supervisor.js';
import { PanelView } from './ui/panel.js';
import { SequenceView } from './ui/sequence.js';
import { SoundView } from './ui/sound.js';
import { el, T, ON, refreshTheme, faint } from './ui/common.js';
import { dialog, dialogOpen, alertBox, confirmBox, promptBox } from './ui/dialogs.js';
import { MenuBar } from './ui/menubar.js';
import { initTooltips, setTipsEnabled } from './ui/tooltip.js';
import { introDialog, keysDialog, legendDialog, aboutDialog, LEVELS } from './ui/help.js';
import { AudioEngine } from './app/audio.js';
import { MidiInput } from './app/midi-input.js';
import { History } from './app/history.js';
import { Prefs } from './app/prefs.js';
import { KEYS, findKey, keyLabel } from './app/keys.js';
import { palettes, applySelectedPalette, PALETTE_CONFIG } from './app/palette.js';
import { SCALES, initScale, setScale, getScale, scaleLabel, onScale } from './app/scale.js';
import { PATCH_EXT, patchFileName, wavFileName, parsePatch, download, chooseFile } from './app/files.js';

const $ = (s) => document.querySelector(s);
const ZOOMS = LEVELS.map((l) => l[0]);
const prefs = new Prefs();
const history = new History();

// ------------------------------------------------------------------ the application object
const app = {
  snap: null, init: null, patchCache: null,
  o: 0, zoom: 'supervisor', octave: 0, held: new Map(), pending: [], waiting: new Map(), nextId: 1,
  audio: null, midi: null, history, prefs,
  get powered() { return !!(this.audio && this.audio.node); },
  send(cmd) {
    if (this.audio && this.audio.node) this.audio.send(cmd);
    else if (cmd.type === 'load' || cmd.type === 'preset' || cmd.type === 'ext') this.pending.push(cmd); // applied at power on
  },
  /** The machine's current patch, from the engine (a Promise). */
  requestPatch(purpose = 'request') {
    if (!this.powered) return Promise.resolve(this.patchCache);
    const id = this.nextId++;
    return new Promise((resolve) => { this.waiting.set(id, resolve); this.send({ type: 'save', purpose, id }); });
  },
  refreshPatch() { clearTimeout(this._rp); this._rp = setTimeout(() => this.send({ type: 'save', purpose: 'cache' }), 60); },
  setOrchestra(o) {
    this.o = (o + 4) % 4;
    document.querySelectorAll('#orchsel button').forEach((b) => { const on = +b.dataset.o === this.o; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    prefs.set('o', this.o);
  },
  setZoom(z) {
    if (!ZOOMS.includes(z)) z = 'supervisor';
    this.zoom = z;
    document.querySelectorAll('#zoom button').forEach((b) => { const on = b.dataset.zoom === z; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    if (this.snap) showView(z);
    prefs.set('zoom', z);
  },
  undo() { const c = history.undo(); if (c) { this.send({ ...c, noUndo: true }); status(`undone: ${history.redoLabel}`); this.refreshPatch(); } updateHistory(); },
  redo() { const c = history.redo(); if (c) { this.send({ ...c, noUndo: true }); status(`redone: ${history.undoLabel}`); this.refreshPatch(); } updateHistory(); },
};
app.setPalette = (id) => { palettes().select(id); applySelectedPalette(); refreshTheme(); };
window.salmar = app; // for the browser tests and for poking at the machine from the console

function showView(z) {
  document.querySelectorAll('#stage .view').forEach((v) => v.classList.toggle('on', v.id === `view-${z}`));
}

// ------------------------------------------------------------------ palette, scale, tooltips
applySelectedPalette();
refreshTheme();
initScale(prefs.get('uiScale'));
initTooltips();
setTipsEnabled(prefs.get('tips'));

const views = {
  supervisor: new SupervisorView($('#view-supervisor'), app),
  panel: new PanelView($('#view-panel'), app),
  sequence: new SequenceView($('#view-sequence'), app),
  sound: new SoundView($('#view-sound'), app),
};

// ------------------------------------------------------------------ status line
let statusTimer;
function status(msg, { error = false, ms = 3000 } = {}) {
  const d = $('#desc');
  d.textContent = msg;
  d.classList.add('message');
  d.classList.toggle('err', error);
  clearTimeout(statusTimer);
  statusTimer = setTimeout(showDescription, error ? Math.max(ms, 6000) : ms);
}
function showDescription() {
  const d = $('#desc');
  d.classList.remove('message', 'err');
  const p = app.init && PRESETS.find((x) => x.id === app.init.presetId);
  d.textContent = p ? `${p.name}: ${p.description}` : app.patchCache ? `${app.patchCache.name || 'loaded patch'}` : 'The machine is off.';
}
window.addEventListener('error', (e) => status(`Something went wrong: ${e.message}`, { error: true }));
window.addEventListener('unhandledrejection', (e) => status(`Something went wrong: ${(e.reason && e.reason.message) || e.reason}`, { error: true }));

// ------------------------------------------------------------------ audio
const audio = new AudioEngine({ workletUrl, onMessage, onState: audioState });
app.audio = audio;

async function powerOn() {
  if (audio.state === 'starting') return;
  if (audio.node) { await audio.toggle(); return; }
  $('#offline-msg').textContent = 'Starting…';
  const st = await audio.start();
  if (st !== 'running') return;
  for (const c of app.pending.splice(0)) audio.send(c);
  clearInterval(app._cache);
  app._cache = setInterval(() => app.send({ type: 'save', purpose: 'cache' }), 700);
  setMorph();
  midi.enable().then(() => { if (prefs.get('midiInput') !== 'all' && midi.ports().some((p) => p.id === prefs.get('midiInput'))) midi.select(prefs.get('midiInput')); });
}

function audioState(a) {
  const b = $('#power');
  const st = a.state;
  b.textContent = st === 'running' ? 'SOUND ON' : st === 'starting' ? 'STARTING' : a.node ? 'SOUND OFF' : 'POWER ON';
  b.classList.toggle('on', st === 'running');
  b.setAttribute('aria-pressed', String(st === 'running'));
  $('#offline-msg').textContent = st === 'error' ? a.error : '';
  statusArea();
  if (st === 'error') {
    alertBox('THE SOUND COULD NOT START', [el('p', {}, a.error), el('p', {}, 'Nothing is lost: patches you saved are files, and stored patches stay in this browser.')]);
  } else if (st === 'suspended' && a.node) status('Sound off. The machine keeps its place; Space switches it back on.');
  else if (st === 'interrupted') status('The system interrupted the sound (another app took the audio). Press Space to resume.', { error: true });
}

// ------------------------------------------------------------------ messages from the engine
function onMessage(d) {
  switch (d.type) {
    case 'snap':
      if (!app.snap) { app.snap = d.s; showView(app.zoom); }
      app.snap = d.s;
      return;
    case 'init':
      app.init = d;
      for (const v of Object.values(views)) if (v.onInit) v.onInit(d);
      $('#preset').value = d.presetId || '';
      showDescription();
      app.refreshPatch();
      return;
    case 'undoable':
      history.push(d);
      updateHistory();
      return;
    case 'patch': {
      if (d.purpose === 'cache') { app.patchCache = d.patch; syncControls(d.patch); }
      const r = app.waiting.get(d.id);
      if (r) { app.waiting.delete(d.id); r(d.patch); }
      return;
    }
    case 'error':
      status(`The engine refused "${d.command}": ${d.message}`, { error: true });
      return;
  }
}

function syncControls(p) {
  const act = document.activeElement;
  if (act !== $('#master')) $('#master').value = p.master;
  if (act !== $('#reverb')) $('#reverb').value = p.reverbMix;
  $('#outmode').value = p.outMode;
  const ext = p.extensions;
  $('#extpanel').hidden = !ext;
  if (ext) $('#extpanel').querySelectorAll('[data-ext]').forEach((inp) => {
    if (inp === act) return;
    if (inp.type === 'checkbox') inp.checked = !!ext[inp.dataset.ext]; else inp.value = ext[inp.dataset.ext];
  });
}

function updateHistory() {
  const u = $('#undo'), r = $('#redo');
  u.disabled = !history.canUndo; r.disabled = !history.canRedo;
  u.dataset.tip = history.canUndo ? `Undo ${history.undoLabel} (${keyLabel('undo')})` : 'Nothing to undo';
  r.dataset.tip = history.canRedo ? `Redo ${history.redoLabel} (${keyLabel('redo')})` : 'Nothing to redo';
}

// ------------------------------------------------------------------ toolbar
const presetSel = $('#preset');
const pieces = el('optgroup', { label: 'Pieces' });
const hist = el('optgroup', { label: 'Demonstrations (documented features)' }), more = el('optgroup', { label: 'Demonstrations with invented parts' });
for (const p of PRESETS) (p.kind === 'piece' ? pieces : p.historical ? hist : more).append(new Option(p.name, p.id));
presetSel.append(pieces, hist, more, new Option('(your patch)', ''));
presetSel.addEventListener('change', () => { if (presetSel.value) loadPreset(presetSel.value); });
function loadPreset(id) {
  app.send({ type: 'preset', id });
  if (!app.powered) { presetSel.value = id; status(`${PRESETS.find((p) => p.id === id).name} will load at power on.`); }
}
$('#zoom').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) app.setZoom(b.dataset.zoom); });
$('#orchsel').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) app.setOrchestra(+b.dataset.o); });
$('#outmode').addEventListener('change', (e) => app.send({ type: 'set', path: 'outMode', value: e.target.value }));
$('#master').addEventListener('input', (e) => app.send({ type: 'set', path: 'master', value: +e.target.value }));
$('#reverb').addEventListener('input', (e) => app.send({ type: 'set', path: 'reverbMix', value: +e.target.value }));
$('#power').addEventListener('click', powerOn);
$('#offline-power').addEventListener('click', powerOn);
$('#offline-intro').addEventListener('click', () => showIntro());
$('#undo').addEventListener('click', () => app.undo());
$('#redo').addEventListener('click', () => app.redo());
$('#panic').addEventListener('click', () => run('panic'));

// extensions (invented; kept in their own strip)
$('#extpanel').querySelectorAll('[data-ext]').forEach((inp) => {
  inp.addEventListener(inp.type === 'checkbox' ? 'change' : 'input', () => {
    app.send({ type: 'extSet', key: inp.dataset.ext, value: inp.type === 'checkbox' ? inp.checked : +inp.value });
  });
});
const morphA = $('#morphA'), morphB = $('#morphB');
for (const p of PRESETS) { morphA.append(new Option(p.name, p.id)); morphB.append(new Option(p.name, p.id)); }
morphB.selectedIndex = 1;
function setMorph() {
  const sr = audio.ctx ? audio.ctx.sampleRate : 48000;
  app.send({ type: 'morphSet', a: buildPreset(morphA.value, sr), b: buildPreset(morphB.value, sr) });
}
morphA.addEventListener('change', setMorph); morphB.addEventListener('change', setMorph);
$('#morph').addEventListener('input', (e) => app.send({ type: 'morph', t: +e.target.value }));
function extensionsOn() { return !!(app.patchCache && app.patchCache.extensions); }
function toggleExtensions() {
  const on = !extensionsOn();
  app.send({ type: 'ext', on });
  $('#extpanel').hidden = !on;
  if (app.patchCache) app.patchCache.extensions = on ? {} : null;
  status(on ? 'Experimental extensions on. They are invented, not part of the historical instrument.' : 'Experimental extensions off: the historical instrument only.');
  app.refreshPatch();
}

// ------------------------------------------------------------------ MIDI
const midi = new MidiInput({
  onMessage: (bytes) => onMidi(bytes),
  onChange: () => statusArea(),
});
app.midi = midi;
function onMidi(bytes) {
  const msg = parseMidi(bytes);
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
  } else if (msg.type === 'bend') app.send({ type: 'set', path: `orch.${o}.keyTransV`, value: msg.value * (2 / 12), noUndo: true });
}
function selectMidi(id) { midi.select(id); prefs.set('midiInput', id); status(id === 'all' ? 'MIDI: listening to every input.' : `MIDI: listening to ${midi.ports().find((p) => p.id === id)?.name || id}.`); }

// ------------------------------------------------------------------ files
async function savePatch() {
  const p = await app.requestPatch('file');
  if (!p) { status('Power the machine on first: there is no patch to save yet.'); return; }
  download(patchFileName(p.name), JSON.stringify(p, null, 1), 'application/json');
  status(`Saved ${patchFileName(p.name)}.`);
}
async function openPatch() {
  const f = await chooseFile(`.json,.${PATCH_EXT},application/json`);
  if (!f) return;
  try { loadPatchObject(parsePatch(await f.text())); } catch (err) { alertBox('THIS FILE CANNOT BE OPENED', err.message); }
}
function loadPatchObject(patch) {
  app.send({ type: 'load', patch });
  presetSel.value = '';
  status(app.powered ? `Loaded "${patch.name}". Undo takes it back.` : `"${patch.name}" will load at power on.`);
}
async function storePatch() {
  if (!prefs.persistent) { alertBox('CANNOT STORE PATCHES HERE', 'This browser is not keeping site data (a private window, or storage is blocked). Use File ▸ Save instead.'); return; }
  const p = await app.requestPatch();
  if (!p) { status('Power the machine on first: there is no patch to store yet.'); return; }
  const name = await promptBox('STORE IN BROWSER', 'Name for this stored patch:', p.name || 'patch');
  if (!name) return;
  if (prefs.slots()[name] && !(await confirmBox('REPLACE STORED PATCH?', `A stored patch called "${name}" exists. Replace it?`, 'Replace'))) return;
  p.name = name;
  status(prefs.storeSlot(name, p) ? `Stored "${name}" in this browser.` : 'The browser refused to store it (storage full?). Use File ▸ Save.', { error: !prefs.persistent });
}
async function forgetPatch(name) {
  if (await confirmBox('FORGET STORED PATCH?', `Forget "${name}"? This cannot be undone.`, 'Forget')) { prefs.deleteSlot(name); status(`Forgot "${name}".`); }
}

// WAV export: renders offline in a Worker through the same EngineHost as the AudioWorklet, so
// the file is exactly what the engine makes (and the machine keeps playing meanwhile).
async function exportWav() {
  const p = await app.requestPatch();
  const presetId = app.init && app.init.presetId;
  const secs = el('select', { 'aria-label': 'length' }, [10, 30, 60, 120, 300].map((s) => new Option(s < 60 ? `${s} seconds` : `${s / 60} minute${s > 60 ? 's' : ''}`, s)));
  secs.value = String(prefs.get('exportSeconds'));
  const fromNow = el('input', { type: 'radio', name: 'from', checked: !!p, disabled: !p });
  const fromStart = el('input', { type: 'radio', name: 'from', checked: !p, disabled: !presetId && !!p });
  const startName = presetId ? PRESETS.find((x) => x.id === presetId).name : (p ? 'the loaded patch' : 'Construction');
  const choice = await dialog({
    title: 'EXPORT WAV', width: 480,
    body: [
      el('p', {}, 'Render the machine offline to a 16-bit stereo WAV file. It plays by itself, so the file is a performance, not a loop.'),
      el('div', { class: 'row' }, el('label', {}, 'Length ', secs)),
      el('div', { class: 'row' }, el('label', {}, fromNow, 'From the machine as it is now')),
      el('div', { class: 'row' }, el('label', {}, fromStart, `From the start of ${startName}`)),
    ],
    buttons: [{ label: 'Cancel', value: null, cancel: true }, { label: 'Export', value: () => ({ seconds: +secs.value, now: fromNow.checked }), default: true }],
  });
  if (!choice) return;
  prefs.set('exportSeconds', choice.seconds);
  const sampleRate = audio.ctx ? audio.ctx.sampleRate : 48000;
  const job = { seconds: choice.seconds, sampleRate, patch: choice.now ? p : null, presetId: choice.now ? null : (presetId || (p ? null : 'construction')) };
  if (!job.patch && !job.presetId) job.patch = p;
  const name = (p && p.name) || startName;
  const bar = el('div');
  const worker = new RenderWorker();
  let done = false;
  const result = dialog({
    title: 'RENDERING', width: 420,
    body: [el('p', {}, `${name}, ${choice.seconds} seconds at ${sampleRate} Hz.`), el('div', { class: 'progress', role: 'progressbar', 'aria-label': 'render progress' }, bar)],
    buttons: [{ label: 'Cancel', value: 'cancel', cancel: true }],
    onOpen: (dlg) => {
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'progress') bar.style.width = `${Math.round(m.p * 100)}%`;
        else if (m.type === 'done') { done = true; dlg.close(m); }
        else if (m.type === 'error') { done = true; dlg.close({ error: m.message }); }
      };
      worker.onerror = (e) => { done = true; dlg.close({ error: e.message || 'the render worker failed' }); };
      worker.postMessage(job);
    },
  });
  const r = await result;
  worker.terminate();
  if (!done || r === 'cancel') { status('Export cancelled.'); return; }
  if (r.error) { alertBox('THE EXPORT FAILED', r.error); return; }
  const file = wavFileName(name, choice.seconds);
  download(file, r.wav, 'audio/wav');
  const s = r.stats;
  status(`Exported ${file}: peak ${Number.isFinite(s.peakDb) ? s.peakDb.toFixed(1) : '-∞'} dBFS${s.clipped ? `, ${s.clipped} samples clipped` : ''}${s.silent ? ' (silent)' : ''}.`, { error: !!s.clipped });
}

// ------------------------------------------------------------------ dialogs
async function showIntro() {
  const r = await introDialog({ powered: app.powered, showAtStart: !prefs.get('introSeen'), onShowAtStart: (v) => prefs.set('introSeen', !v) });
  if (r === 'power') await powerOn();
  else if (r === 'keys') await keysDialog();
}
function paletteDialog() {
  const lib = palettes();
  const host = el('div', { class: 'paletteeditor-host' });
  const apply = (c) => { applyPalette(PALETTE_CONFIG, c); refreshTheme(); };
  return dialog({
    title: 'PALETTE', width: Math.round(PALETTE_EDITOR_WIDTH * 1.5) + 40, label: 'Palette',
    body: [el('p', {}, 'Colours only: the music is not affected. Classic is the family\'s 1-bit black and white; in it the orchestras are told apart by letter and mark shape.'), host],
    buttons: [{ label: 'Done', value: true, default: true, cancel: true }],
    onOpen: () => {
      const ed = paletteEditor(host, lib, { apply, onChange: () => refreshTheme() });
      host.style.width = `${ed.width}px`; host.style.height = `${ed.height}px`;
    },
  });
}
function toggleFullScreen() {
  const d = document;
  if (d.fullscreenElement) d.exitFullscreen?.();
  else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(() => status('This browser refused full screen.'));
  else status('Full screen is not available in this browser.');
}
document.addEventListener('fullscreenchange', () => statusArea());

// ------------------------------------------------------------------ commands (one table: keys and menus)
const COMMANDS = {
  audio: () => powerOn(),
  panic: () => { app.send({ type: 'panic' }); app.held.clear(); status('Panic: key transpositions and direct play cleared.'); },
  prevOrch: () => app.setOrchestra(app.o - 1),
  nextOrch: () => app.setOrchestra(app.o + 1),
  zoomOut: () => app.setZoom(ZOOMS[(ZOOMS.indexOf(app.zoom) + 3) % 4]),
  zoomIn: () => app.setZoom(ZOOMS[(ZOOMS.indexOf(app.zoom) + 1) % 4]),
  octDown: () => { app.octave = Math.max(-3, app.octave - 1); prefs.set('octave', app.octave); status(`Macro keys: octave ${app.octave}`); },
  octUp: () => { app.octave = Math.min(3, app.octave + 1); prefs.set('octave', app.octave); status(`Macro keys: octave ${app.octave}`); },
  open: () => openPatch(),
  save: () => savePatch(),
  exportWav: () => exportWav(),
  undo: () => app.undo(),
  redo: () => app.redo(),
  extensions: () => toggleExtensions(),
  fullScreen: () => toggleFullScreen(),
  shortcuts: () => keysDialog(),
  intro: () => showIntro(),
};
function run(id) { const f = COMMANDS[id]; if (f) f(); }

// ------------------------------------------------------------------ menus
const k = (id) => keyLabel(id);
const statusEl = el('div', { class: 'status' });
const menus = [
  { label: 'logo', cls: 'logo', aria: 'Sal-Mar Superstar', title: el('span', {}, el('span', { class: 'logo-lamps', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i')), el('span', { class: 'wide' }, ' SAL-MAR SUPERSTAR')),
    items: () => [{ label: 'About Sal-Mar Superstar…', action: aboutDialog }, '-', { label: 'Introduction…', key: k('intro'), action: showIntro }, { label: 'Keyboard Shortcuts…', key: k('shortcuts'), action: keysDialog }] },
  { label: 'FILE', items: () => {
    const slots = Object.keys(prefs.slots());
    return [
      { label: 'Patches', sub: () => {
        const item = (p) => ({ label: p.name + (p.historical || /invented/i.test(p.name) ? '' : ' (invented parts)'), checked: !!(app.init && app.init.presetId === p.id), action: () => loadPreset(p.id) });
        return [...PRESETS.filter((p) => p.kind === 'piece').map(item), '-', ...PRESETS.filter((p) => p.kind !== 'piece').map(item)];
      } },
      '-',
      { label: 'Open…', key: k('open'), action: openPatch },
      { label: 'Save', key: k('save'), action: savePatch, disabled: !app.powered },
      '-',
      { label: 'Store in Browser…', action: storePatch, disabled: !app.powered },
      { label: 'Stored Patches', disabled: !slots.length, sub: () => slots.map((n) => ({ label: n, action: () => loadPatchObject(prefs.slots()[n]) })) },
      { label: 'Forget Stored Patch', disabled: !slots.length, sub: () => slots.map((n) => ({ label: n, action: () => forgetPatch(n) })) },
      '-',
      { label: 'Export WAV…', key: k('exportWav'), action: exportWav },
    ];
  } },
  { label: 'EDIT', items: () => [
    { label: history.canUndo ? `Undo ${history.undoLabel}` : 'Undo', key: k('undo'), disabled: !history.canUndo, action: () => app.undo() },
    { label: history.canRedo ? `Redo ${history.redoLabel}` : 'Redo', key: k('redo'), disabled: !history.canRedo, action: () => app.redo() },
    '-',
    { label: 'Panic', key: k('panic'), action: () => run('panic') },
  ] },
  { label: 'VIEW', items: () => [
    ...LEVELS.map(([id, name], i) => ({ label: `${i + 1} ${name}`, checked: app.zoom === id, key: i === 0 ? '↑ ↓' : '', action: () => app.setZoom(id) })),
    '-',
    ...[0, 1, 2, 3].map((o) => ({ label: `Orchestra ${ON[o]}`, checked: app.o === o, key: o === 0 ? '← →' : '', action: () => app.setOrchestra(o) })),
    '-',
    { label: 'Interface Size', sub: () => SCALES.map((s) => ({ label: scaleLabel(s), checked: Math.abs(getScale() - s) < 1e-6, action: () => { setScale(s); prefs.set('uiScale', s); } })) },
    { label: 'Palette…', action: paletteDialog },
    { label: 'Full Screen', key: k('fullScreen'), checked: !!document.fullscreenElement, action: toggleFullScreen },
  ] },
  { label: 'MIDI', items: () => {
    const ports = midi.ports();
    return [
      midi.state === 'ready' ? { label: 'MIDI Input On', checked: true, disabled: true } : { label: midi.supported ? 'Turn MIDI Input On' : 'No Web MIDI in This Browser', disabled: !midi.supported || midi.state === 'pending', action: () => midi.enable() },
      { label: 'Input', disabled: midi.state !== 'ready', sub: () => [{ label: 'All Inputs', checked: midi.selected === 'all', action: () => selectMidi('all') }, '-', ...(ports.length ? ports.map((p) => ({ label: p.name, checked: midi.selected === p.id, action: () => selectMidi(p.id) })) : [{ label: 'No inputs connected', disabled: true }])] },
      '-',
      { label: 'Channels 1-4 → orchestras A-D', disabled: true },
      { label: 'Other channels → the panel\'s orchestra', disabled: true },
      { label: 'MIDI Map…', action: keysDialog },
      '-',
      { label: 'Panic', key: k('panic'), action: () => run('panic') },
    ];
  } },
  { label: 'OPTIONS', items: () => [
    { label: 'Experimental Extensions', key: k('extensions'), checked: extensionsOn(), action: toggleExtensions, tip: 'Invented additions, kept apart from the historical instrument' },
    { label: 'Output', sub: () => [
      { label: 'Quad Studio', checked: !app.patchCache || app.patchCache.outMode !== 'concert', action: () => app.send({ type: 'set', path: 'outMode', value: 'quad' }) },
      { label: '24 Loudspeakers (Concert)', checked: !!app.patchCache && app.patchCache.outMode === 'concert', action: () => app.send({ type: 'set', path: 'outMode', value: 'concert' }) },
    ] },
    '-',
    { label: 'Show Tips', checked: prefs.get('tips'), action: () => { prefs.set('tips', !prefs.get('tips')); setTipsEnabled(prefs.get('tips')); } },
    { label: 'Show Introduction at Start', checked: !prefs.get('introSeen'), action: () => prefs.set('introSeen', !prefs.get('introSeen')) },
  ] },
  { label: 'HELP', items: () => [
    { label: 'Introduction…', key: k('intro'), action: showIntro },
    { label: 'Keyboard Shortcuts…', key: k('shortcuts'), action: keysDialog },
    { label: 'Authenticity Labels…', action: legendDialog },
    '-',
    { label: 'About Sal-Mar Superstar…', action: aboutDialog },
  ] },
];
const menubar = new MenuBar($('#menubar'), menus, statusEl);
$('footer .legend').addEventListener('click', legendDialog);

function statusArea() {
  const st = audio.state;
  const audioTxt = { off: 'OFF', starting: 'STARTING', running: 'SOUND ON', suspended: 'SOUND OFF', interrupted: 'INTERRUPTED', error: 'NO SOUND' }[st];
  statusEl.replaceChildren(
    el('span', { class: st === 'error' ? 'err' : st === 'running' ? 'on' : '', title: st === 'error' ? audio.error : 'Audio (Space)' }, audioTxt),
    el('span', { class: 'clickable' + (midi.state === 'denied' ? ' err' : ''), title: midi.state === 'denied' ? `MIDI was blocked: ${midi.error}` : 'MIDI input (MIDI menu)', onclick: () => { if (midi.state === 'off') midi.enable(); } }, midi.status()),
    el('span', { class: 'wide cpu', title: 'Engine load (share of the audio time budget)' }, app.snap && st === 'running' && app.snap.cpu > 0 ? `CPU ${Math.round(app.snap.cpu * 100)}%` : ''),
    el('button', { title: `Full screen (${k('fullScreen')})`, 'aria-label': 'full screen', onclick: toggleFullScreen }, document.fullscreenElement ? '▣' : '□'),
  );
}

// ------------------------------------------------------------------ keyboard
window.addEventListener('keydown', (e) => {
  if (dialogOpen() || menubar.isOpen || e.defaultPrevented) return;
  const typing = e.target.matches && e.target.matches('input[type=number], input[type=text], select, textarea');
  const d = findKey(e);
  if (d && !(typing && !d.keys.some((c) => c.mod || c.alt))) {
    e.preventDefault();
    if (d.noRepeat && e.repeat) return;
    run(d.id);
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const note = keyToNote(e.key, app.octave);
  if (note == null) return;
  if (e.target.matches && e.target.matches('input[type=range]')) e.target.blur();
  app.held.set(e.code, { note, o: app.o });
  app.send({ type: 'noteOn', o: app.o, note, vel: 0.85 });
  e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  const h = app.held.get(e.code);
  if (!h) return;
  app.held.delete(e.code);
  app.send({ type: 'noteOff', o: h.o, note: h.note });
});
window.addEventListener('blur', () => { for (const h of app.held.values()) app.send({ type: 'noteOff', o: h.o, note: h.note }); app.held.clear(); });

// ------------------------------------------------------------------ drawing
const meter = $('#meter'), mctx = meter.getContext('2d');
function frame() {
  const s = app.snap;
  if (s) {
    try { views[app.zoom].render(s); } catch (err) { console.error(err); if (!app._drawErr) { app._drawErr = true; status(`A view failed to draw: ${err.message}`, { error: true }); } }
    drawMeter(s);
    if ((app._f = (app._f || 0) + 1) % 30 === 0) statusArea();
  }
  requestAnimationFrame(frame);
}
function drawMeter(s) {
  const dpr = window.devicePixelRatio || 1, w = meter.clientWidth || 120, h = meter.clientHeight || 28;
  if (meter.width !== Math.round(w * dpr)) { meter.width = Math.round(w * dpr); meter.height = Math.round(h * dpr); }
  mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  mctx.fillStyle = T.paper; mctx.fillRect(0, 0, w, h);
  const bar = (v, y) => { mctx.fillStyle = v > 0.98 ? T.act : T.ink; mctx.fillRect(2, y, Math.min(1, v) * (w - 4), 4); };
  bar(s.meters.L, 2); bar(s.meters.R, 8);
  mctx.strokeStyle = T.orch[app.o]; mctx.lineWidth = 1; mctx.beginPath();
  const n = s.scope.length, mid = 14 + (h - 14) / 2;
  for (let i = 0; i < w; i++) mctx.lineTo(i, mid - s.scope[Math.floor((i / w) * n)] * (h - 14) * 0.5);
  mctx.stroke();
  mctx.strokeStyle = faint(0.3); mctx.beginPath(); mctx.moveTo(0, 13.5); mctx.lineTo(w, 13.5); mctx.stroke();
}
onScale(() => { for (const v of Object.values(views)) if (v.onInit) v.onInit(app.init); });

// ------------------------------------------------------------------ start
app.octave = prefs.get('octave');
app.setOrchestra(prefs.get('o'));
app.setZoom(prefs.get('zoom'));
audioState(audio);
updateHistory();
showDescription();
requestAnimationFrame(frame);
if (!prefs.get('introSeen')) { prefs.set('introSeen', true); showIntro(); }
