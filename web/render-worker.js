// Offline rendering for WAV export, in a Worker so the interface keeps running. It loads the
// patch it is given into a fresh engine (through the same EngineHost as the AudioWorklet),
// renders it, and encodes 16-bit WAV with Slop Factory Core's encoder.
import { encodeWav16, levelStats } from '@slopfactory/core/export';
import { EngineHost } from './host.js';

self.onmessage = async (e) => {
  const { patch, presetId, seconds, sampleRate } = e.data;
  try {
    const host = new EngineHost(sampleRate);
    if (presetId) host.loadPreset(presetId); else host.loadPatch(patch);
    const ch = host.render(seconds, (p) => self.postMessage({ type: 'progress', p }));
    const stats = levelStats(ch);
    const wav = await encodeWav16(ch, sampleRate);
    self.postMessage({ type: 'done', wav, stats }, [wav.buffer]);
  } catch (err) {
    self.postMessage({ type: 'error', message: String((err && err.message) || err) });
  }
};
