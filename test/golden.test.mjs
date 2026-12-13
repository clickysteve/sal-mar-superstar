// Audio regression: every demo patch must render bit-for-bit as it did before the Slop Factory
// integration (reference recorded by `node tools/golden.mjs --write` on the pre-integration engine).
// The pieces were added later; their references were recorded when they were written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../web/engine/presets.js';
import { renderPreset, fingerprint, readGolden } from '../tools/golden.mjs';

const golden = await readGolden();

test('reference audio covers every demo patch', () => {
  assert.deepEqual(Object.keys(golden.presets).sort(), PRESETS.map((p) => p.id).sort());
});

for (const p of PRESETS) {
  test(`audio unchanged: ${p.id}`, () => {
    const f = fingerprint(renderPreset(p, golden.seconds, golden.sampleRate));
    const g = golden.presets[p.id];
    assert.ok(f.rmsL > 1e-4 && f.rmsR > 1e-4, 'patch is silent');
    assert.ok(Math.abs(f.rmsL - g.rmsL) < 1e-9, `RMS L ${f.rmsL} vs ${g.rmsL}`);
    assert.equal(f.sha256, g.sha256, 'samples differ from the reference render');
  });
}
