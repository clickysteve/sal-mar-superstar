// Browser smoke test (Chromium via the pre-installed Playwright): starts the
// local server, powers the instrument on, checks that the AudioWorklet runs
// and produces sound, exercises every zoom level, a preset change, keyboard
// input and a save, and fails on any console error. Screenshots go to
// test-results/.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { createServer } from '../../tools/serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const server = createServer();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
await mkdir('test-results', { recursive: true });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let ok = true;
const check = (cond, label) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`); if (!cond) ok = false; };

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: Number(process.env.DPR || 1) });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.click('#poweron');
  await page.waitForFunction(() => window.salmar && window.salmar.snap && window.salmar.patchCache, null, { timeout: 15000 });
  check(await page.evaluate(() => window.salmar.ctx.state === 'running'), 'AudioContext running');
  await page.waitForTimeout(1500);
  const t = await page.evaluate(() => window.salmar.snap.t);
  check(t > 1, `engine time advances (${t.toFixed(2)} s)`);
  const peak = await page.evaluate(async () => {
    let p = 0;
    for (let i = 0; i < 20; i++) { p = Math.max(p, window.salmar.snap.meters.L, window.salmar.snap.meters.R); await new Promise((r) => setTimeout(r, 100)); }
    return p;
  });
  check(peak > 0.01, `audible output (peak ${peak.toFixed(3)})`);
  for (const z of ['supervisor', 'panel', 'sequence', 'sound']) {
    await page.click(`#zoom button[data-zoom=${z}]`);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/${z}.png` });
    check(await page.isVisible(`#view-${z} canvas`), `${z} view renders a canvas`);
  }
  // panel interaction: toggle a lamp, check the machine follows
  await page.click('#zoom button[data-zoom=panel]');
  await page.click('#orchsel button[data-o="1"]');
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => window.salmar.snap.orch[1].fields.find((f) => f[0] === 'tempo')[1]);
  await page.locator('.switchboard .field').first().locator('.lamp').last().click();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.salmar.snap.orch[1].fields.find((f) => f[0] === 'tempo')[1]);
  check(after === (before ^ 1), `touch switch toggles field bit (${before} -> ${after})`);
  // keyboard macro input
  await page.keyboard.down('q');
  await page.waitForTimeout(200);
  const kt = await page.evaluate(() => window.salmar.snap.orch[1].keyTransV);
  await page.keyboard.up('q');
  check(Math.abs(kt) < 1e-9, `key Q (C4) sets transposition 0 V on orchestra B (${kt})`);
  await page.keyboard.down('i');
  await page.waitForTimeout(200);
  check(Math.abs(await page.evaluate(() => window.salmar.snap.orch[1].keyTransV) - 1) < 1e-9, 'key I (C5) transposes +1 V');
  await page.keyboard.up('i');
  // presets
  for (const id of ['concert', 'percussion', 'coupling']) {
    await page.selectOption('#preset', id);
    await page.waitForFunction((x) => window.salmar.snap.presetId === x, id, { timeout: 5000 });
  }
  check(true, 'preset switching');
  await page.click('#zoom button[data-zoom=supervisor]');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/concert-supervisor.png' });
  // extensions
  await page.click('#extbtn');
  await page.waitForTimeout(300);
  check(await page.isVisible('#extpanel'), 'extensions panel shown');
  await page.click('#extbtn');
  // save to file
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  check(download.suggestedFilename().endsWith('.salmar.json'), `save produces a patch file (${download.suggestedFilename()})`);
  // mobile layout
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#zoom button[data-zoom=sound]');
  await page.waitForTimeout(600);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, 'no horizontal page scroll at phone width');
  await page.screenshot({ path: 'test-results/phone-sound.png' });
} catch (err) {
  console.error(err);
  ok = false;
} finally {
  check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await browser.close();
  server.close();
}
process.exit(ok ? 0 : 1);
