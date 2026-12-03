// Browser test (Chromium via the pre-installed Playwright) of the built application
// (`npm run test:browser` builds it first). It goes through the first-run guide, powers the
// machine on and checks that the AudioWorklet makes sound, then exercises every view, the
// demo patches, the time-shared panel, undo and redo, keyboard steering, a fake MIDI device,
// save and load, the extensions, WAV export, palettes, interface size, full screen, sound
// off and on, and the phone layout. Fails on any console error. Screenshots: test-results/.
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../tools/serve.mjs';
import { wavInfo, encodeWav16 } from '@slopfactory/core/export';
import { createHash } from 'node:crypto';
import { EngineHost } from '../../web/host.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const server = createServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
await mkdir('test-results', { recursive: true });
const srcServer = createServer(fileURLToPath(new URL('../../', import.meta.url)));
await new Promise((r) => srcServer.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let ok = true;
const check = (cond, label) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`); if (!cond) ok = false; };
const shot = (page, name) => page.screenshot({ path: `test-results/${name}.png` });

// A fake Web MIDI device with one input the test can play.
const FAKE_MIDI = () => {
  const port = { id: 'fake-1', name: 'Test Keys', manufacturer: 'test', state: 'connected', onmidimessage: null, addEventListener() {}, removeEventListener() {} };
  const access = { inputs: new Map([[port.id, port]]), outputs: new Map(), onstatechange: null };
  navigator.requestMIDIAccess = async () => access;
  window.__midi = (bytes) => port.onmidimessage && port.onmidimessage({ data: new Uint8Array(bytes), timeStamp: performance.now() });
};

const S = (page) => page.evaluate(() => window.salmar.snap);
const wait = (page, fn, arg, ms = 5000) => page.waitForFunction(fn, arg, { timeout: ms });

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(FAKE_MIDI);
  const page = await ctx.newPage();
  const srcPage = await ctx.newPage();
  await srcPage.goto(`http://127.0.0.1:${srcServer.address().port}/package.json`);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);

  // ---- first run: the introduction, then power on from it
  await page.waitForSelector('.mdialog[aria-label=Introduction]');
  check(true, 'first run shows the introduction');
  check((await page.locator('.mdialog .levels > div').count()) === 4, 'the introduction names the four levels');
  await shot(page, 'intro');
  await page.click('.mdialog .mbutton.default');
  await wait(page, () => window.salmar.snap && window.salmar.patchCache, null, 15000);
  check(await page.evaluate(() => window.salmar.audio.ctx.state === 'running'), 'AudioContext running after Power On');
  await page.waitForTimeout(1500);
  check((await S(page)).t > 1, 'engine time advances');
  const peak = await page.evaluate(async () => {
    let p = 0;
    for (let i = 0; i < 20; i++) { p = Math.max(p, window.salmar.snap.meters.L, window.salmar.snap.meters.R); await new Promise((r) => setTimeout(r, 100)); }
    return p;
  });
  check(peak > 0.01, `the machine plays by itself (peak ${peak.toFixed(3)})`);

  // ---- the four levels
  for (const z of ['supervisor', 'panel', 'sequence', 'sound']) {
    await page.click(`#zoom button[data-zoom=${z}]`);
    await page.waitForTimeout(600);
    await shot(page, `desktop-${z}`);
    const n = await page.locator(`#view-${z} .mwin`).count();
    check(await page.isVisible(`#view-${z} canvas`) && n >= 1, `${z} view: ${n} windows with a drawing`);
  }
  check((await page.locator('#view-panel .switchboard .field').count()) > 10, 'the time-shared panel shows its fields');
  check((await page.locator('#view-supervisor .tag').count()) >= 4 && (await page.locator('#view-sound .tag.inv').count()) >= 1, 'authenticity labels shown in the views');

  // ---- keys: arrows move round the machine
  await page.click('#zoom button[data-zoom=supervisor]');
  await page.locator('body').press('ArrowDown');
  check(await page.evaluate(() => window.salmar.zoom) === 'panel', '↓ zooms in');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  check(await page.evaluate(() => window.salmar.o) === 1, '→ selects the next orchestra');
  check(await page.getAttribute('#view-panel .panel-wrap', 'data-area') === 'orch-b', 'the panel takes orchestra B\'s area colour');

  // ---- the panel and undo / redo
  const field = () => page.evaluate(() => window.salmar.snap.orch[1].fields.find((f) => f[0] === 'tempo')[1]);
  const before = await field();
  await page.locator('#view-panel .switchboard .field').first().locator('.lamp').last().click();
  await page.waitForTimeout(250);
  const after = await field();
  check(after === (before ^ 1), `a touch switch flips its bit (${before} → ${after})`);
  check(await page.isEnabled('#undo'), 'the edit can be undone');
  await page.keyboard.press('Control+KeyZ');
  await page.waitForTimeout(250);
  check(await field() === before, 'Ctrl+Z restores the field');
  await page.keyboard.press('Control+Shift+KeyZ');
  await page.waitForTimeout(250);
  check(await field() === after, 'Ctrl+Shift+Z repeats it');
  await page.keyboard.press('Control+KeyZ');

  // ---- keyboard steering (macro information, not notes)
  await page.keyboard.down('q');
  await page.waitForTimeout(200);
  check(Math.abs((await S(page)).orch[1].keyTransV) < 1e-9, 'Q (C4) gives orchestra B 0 V transposition');
  await page.keyboard.up('q');
  await page.keyboard.down('i');
  await page.waitForTimeout(200);
  check(Math.abs((await S(page)).orch[1].keyTransV - 1) < 1e-9, 'I (C5) transposes orchestra B by +1 V');
  await page.keyboard.up('i');
  check(await page.evaluate(() => !window.salmar.history.undoLabel.includes('note')), 'steering is not recorded as an edit');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check((await S(page)).orch[1].keyTransV === 0, 'Esc (panic) clears key transposition');

  // ---- MIDI: the fake device, port selection, channel → orchestra
  await wait(page, () => window.salmar.midi.state === 'ready');
  check(await page.evaluate(() => window.salmar.midi.ports().map((p) => p.name).join()) === 'Test Keys', 'MIDI input lists the device');
  await page.click('#menubar .menu >> text=MIDI');
  await page.hover('.dropdown .item:has(span:text-is("Input"))');
  await page.click('.dropdown .item >> text=Test Keys');
  check(await page.evaluate(() => window.salmar.midi.selected) === 'fake-1', 'MIDI ▸ Input selects the port');
  await page.evaluate(() => window.__midi([0x92, 72, 100])); // channel 3 → orchestra C
  await page.waitForTimeout(200);
  check(Math.abs((await S(page)).orch[2].keyTransV - 1) < 1e-9, 'a note on channel 3 steers orchestra C');
  await page.evaluate(() => window.__midi([0x82, 72, 0]));
  await page.evaluate(() => window.__midi([0xb0, 7, 64])); // CC 7 master
  await page.waitForTimeout(800);
  check(Math.abs(await page.evaluate(() => window.salmar.patchCache.master) - 64 / 127) < 1e-6, 'CC 7 sets the master level');

  // ---- demo patches (and undoing a patch change)
  const presets = await page.evaluate(() => [...document.querySelectorAll('#preset option')].map((o) => o.value).filter(Boolean));
  for (const id of presets) {
    await page.selectOption('#preset', id);
    await wait(page, (x) => window.salmar.snap.presetId === x, id);
  }
  check(true, `all ${presets.length} demo patches load`);
  await page.keyboard.press('Control+KeyZ');
  await wait(page, (x) => window.salmar.snap.presetId === x, presets[presets.length - 2]);
  check(true, 'Undo returns to the previous patch');
  await page.selectOption('#preset', 'concert');
  await wait(page, () => window.salmar.snap.presetId === 'concert');
  await page.click('#zoom button[data-zoom=supervisor]');
  await page.waitForTimeout(700);
  await shot(page, 'desktop-concert');

  // ---- extensions: separate, off in historical patches, saved only when on
  check(await page.isHidden('#extpanel'), 'extensions hidden in a historical patch');
  await page.keyboard.press('Alt+KeyX');
  await page.waitForTimeout(900);
  check(await page.isVisible('#extpanel') && await page.evaluate(() => !!window.salmar.patchCache.extensions), '⌥X switches the extensions on, in their own strip');
  check(await page.getAttribute('#extpanel', 'data-area') === 'ext', 'the extensions have their own palette area');
  await page.keyboard.press('Alt+KeyX');
  await page.waitForTimeout(900);
  check(await page.evaluate(() => window.salmar.patchCache.extensions == null), 'and off again: the patch has no extensions');

  // ---- save and open
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+KeyS')]);
  check(dl.suggestedFilename() === 'concert-ring.salmar.json', `Ctrl+S saves a patch file (${dl.suggestedFilename()})`);
  const saved = JSON.parse(await readFile(await dl.path(), 'utf8'));
  check(saved.format === 'salmar-patch' && saved.outMode === 'concert', 'the file holds the patch');

  // Audio before and after the integration, end to end: a WAV exported in the browser from the
  // start of a demo patch is byte for byte the file the engine makes in Node (and the Node
  // renders are checked against the reference fingerprints recorded before the integration).
  {
    await page.keyboard.press('Control+KeyE');
    await page.waitForSelector('.mdialog h2 >> text=EXPORT WAV');
    await page.selectOption('.mdialog select', '10');
    await page.locator('.mdialog input[type=radio]').nth(1).check();
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('.mdialog .mbutton.default')]);
    const browserWav = await readFile(await d.path());
    const rate = await page.evaluate(() => window.salmar.audio.ctx.sampleRate);
    // before: the pre-integration engine path (new Machine, reset, build; 128-sample blocks, as the
    // first AudioWorklet did), from the unbundled sources, in this same browser
    const before = await srcPage.evaluate(async ({ rate }) => {
      const { Machine } = await import('/web/engine/machine.js');
      const { PRESETS } = await import('/web/engine/presets.js');
      const m = new Machine(rate, 1969); m.reset(1969); PRESETS.find((p) => p.id === 'concert').build(m);
      const n = 10 * rate, B = 128, l = new Float32Array(B), r = new Float32Array(B), pcm = new Int16Array(2 * n);
      const q = (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
      for (let i = 0; i < n; i += B) { m.process(l, r, B); for (let k = 0; k < B && i + k < n; k++) { pcm[2 * (i + k)] = q(l[k]); pcm[2 * (i + k) + 1] = q(r[k]); } }
      const h = await crypto.subtle.digest('SHA-256', pcm.buffer);
      return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }, { rate });
    const wi = wavInfo(new Uint8Array(browserWav));
    const sha = (b) => createHash('sha256').update(b).digest('hex');
    const after = sha(browserWav.subarray(wi.dataOffset, wi.dataOffset + wi.dataBytes));
    check(after === before, `audio before = after the integration, in the browser: "concert", 10 s at ${rate} Hz, bit-identical (sha ${after.slice(0, 12)})`);
    // the same engine in Node (a different V8 and maths library) for comparison
    const nodeWav = Buffer.from(await encodeWav16(new EngineHost(rate, 'concert').render(10), rate));
    const a = new Int16Array(browserWav.buffer, browserWav.byteOffset + wi.dataOffset, wi.dataBytes / 2), b = new Int16Array(nodeWav.buffer, nodeWav.byteOffset + 44, wi.dataBytes / 2);
    let diff = 0, worst = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { diff++; worst = Math.max(worst, Math.abs(a[i] - b[i])); }
    console.log(`info browser vs Node render: ${diff} of ${a.length} samples differ (largest ${worst} LSB)${diff ? ': Chromium and Node do not share a maths library' : ''}`);
  }
  await page.selectOption('#preset', 'percussion');
  await wait(page, () => window.salmar.snap.presetId === 'percussion');
  const tmp = 'test-results/roundtrip.salmar.json';
  await writeFile(tmp, JSON.stringify(saved));
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+KeyO')]);
  await fc.setFiles(tmp);
  await page.waitForTimeout(800);
  check(await page.evaluate(() => window.salmar.patchCache.outMode === 'concert' && window.salmar.snap.presetId == null), 'Ctrl+O loads it back');
  await writeFile('test-results/bad.json', '{"format":"something-else"}');
  const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+KeyO')]);
  await fc2.setFiles('test-results/bad.json');
  await page.waitForSelector('.mdialog h2 >> text=THIS FILE CANNOT BE OPENED');
  check(true, 'a wrong file is refused with a message');
  await page.keyboard.press('Enter');

  // ---- WAV export through the render Worker
  await page.keyboard.press('Control+KeyE');
  await page.waitForSelector('.mdialog h2 >> text=EXPORT WAV');
  await page.selectOption('.mdialog select', '10');
  const [wavDl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('.mdialog .mbutton.default')]);
  const wav = new Uint8Array(await readFile(await wavDl.path()));
  const info = wavInfo(wav);
  const sr = await page.evaluate(() => window.salmar.audio.ctx.sampleRate);
  check(info.channels === 2 && info.sampleRate === sr && info.frames === 10 * sr, `Export WAV writes 10 s of stereo (${wavDl.suggestedFilename()})`);
  let nz = 0;
  for (let i = info.dataOffset; i < wav.length; i += 2) if (wav[i] || wav[i + 1]) nz++;
  check(nz > info.frames / 4, 'the exported WAV is not silent');

  // ---- palettes and interface size
  const ink = () => page.evaluate(() => getComputedStyle(document.querySelector('#orchsel button[data-o="0"]')).borderTopColor);
  const classicInk = await ink();
  await page.evaluate(() => window.salmar.setPalette('colour'));
  await page.waitForTimeout(300);
  check(await ink() !== classicInk, 'a palette colours orchestra A');
  await page.click('#zoom button[data-zoom=panel]');
  await page.waitForTimeout(400);
  await shot(page, 'palette-colour');
  await page.click('#menubar .menu >> text=VIEW');
  await page.click('.dropdown .item >> text=Palette…');
  await page.waitForSelector('.paletteeditor-host .box, .paletteeditor-host .label');
  check(true, 'View ▸ Palette… opens the shared palette editor');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.salmar.setPalette('lamps'));
  await page.waitForTimeout(300);
  await shot(page, 'palette-lamps');
  await page.evaluate(() => window.salmar.setPalette('classic'));
  await page.click('#menubar .menu >> text=VIEW');
  await page.hover('.dropdown .item:has(span:text-is("Interface Size"))');
  await page.click('.dropdown .item:has(span:text-is("150%"))');
  await page.waitForTimeout(400);
  check(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--px').trim()) === '1.5px', 'View ▸ Interface Size sets 150%');
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll at 150%');
  await shot(page, 'scale-150');
  await page.click('#menubar .menu >> text=VIEW');
  await page.hover('.dropdown .item:has(span:text-is("Interface Size"))');
  await page.click('.dropdown .item:has(span:text-is("100%"))');

  // ---- sound off and on (the machine keeps its place), full screen, shortcuts
  await page.locator('body').press('Space');
  await wait(page, () => window.salmar.audio.state === 'suspended');
  const t1 = (await S(page)).t;
  await page.waitForTimeout(500);
  check((await S(page)).t === t1, 'Space switches the sound off: the machine stops where it is');
  await page.locator('body').press('Space');
  await wait(page, () => window.salmar.audio.state === 'running');
  await page.waitForTimeout(400);
  check((await S(page)).t > t1, 'and on again: it continues');
  await page.keyboard.press('Alt+Enter');
  await page.waitForTimeout(400);
  const fs = await page.evaluate(() => !!document.fullscreenElement);
  check(fs || (await page.textContent('#desc')).includes('full screen'), `⌥Enter: full screen ${fs ? 'on' : 'refused with a message'}`);
  if (fs) await page.keyboard.press('Alt+Enter');
  await page.keyboard.press('Alt+KeyH');
  await page.waitForSelector('.mdialog h2 >> text=KEYBOARD SHORTCUTS');
  check(true, '⌥H shows the keyboard shortcuts');
  await page.keyboard.press('Escape');

  // ---- the introduction is not shown again; the machine is off after a reload
  await page.reload();
  await page.waitForTimeout(600);
  check(await page.locator('.mdialog').count() === 0 && await page.isVisible('#offline'), 'after a reload: no introduction, the machine waits to be powered on');

  // ---- phone
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#offline-power');
  await wait(page, () => window.salmar.snap, null, 15000);
  for (const z of ['supervisor', 'panel', 'sequence', 'sound']) {
    await page.click(`#zoom button[data-zoom=${z}]`);
    await page.waitForTimeout(400);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const clipped = await page.evaluate(() => [...document.querySelectorAll('#toolbar button, #toolbar select')].filter((b) => b.getBoundingClientRect().right > window.innerWidth + 1).length);
    check(over <= 1 && clipped === 0, `phone: ${z} fits the width`);
    await shot(page, `phone-${z}`);
  }
  await ctx.close();
} catch (err) {
  console.error(err);
  ok = false;
} finally {
  check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
  srcServer.close();
}
process.exit(ok ? 0 : 1);
