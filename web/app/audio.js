// Audio lifecycle: starting, suspending, resuming and shutting down the AudioContext and the
// engine's AudioWorklet, with the reasons for a failure put in words a player can act on.
// The same order as Slop Factory Core's own start-up (context, then worklet module, then
// node), and like Core it reports what is unavailable instead of failing silently.
export class AudioEngine {
  constructor({ workletUrl, processor = 'salmar', onMessage = () => {}, onState = () => {}, win = globalThis } = {}) {
    Object.assign(this, { workletUrl, processor, onMessage, onState, win });
    this.ctx = null; this.node = null; this.state = 'off'; this.error = '';
  }
  set(state, error = '') { this.state = state; this.error = error; this.onState(this); }
  get running() { return this.state === 'running'; }

  async start() {
    if (this.state === 'running' || this.state === 'starting') return this.state;
    if (this.ctx && this.node) return this.resume();
    this.set('starting');
    try {
      const W = this.win;
      if (W.isSecureContext === false) throw new AudioStartError('insecure', 'Audio needs a secure page (https or localhost).');
      const AC = W.AudioContext || W.webkitAudioContext;
      if (!AC) throw new AudioStartError('unsupported', 'This browser has no Web Audio.');
      const ctx = new AC({ latencyHint: 'interactive' });
      if (!ctx.audioWorklet || !W.AudioWorkletNode) { ctx.close?.(); throw new AudioStartError('unsupported', 'This browser has no AudioWorklet, which the engine needs. Use a current Chrome, Edge, Firefox or Safari.'); }
      try { await ctx.audioWorklet.addModule(this.workletUrl); } catch (e) { ctx.close?.(); throw new AudioStartError('module', `The engine could not be loaded (${e.message || e}).`); }
      const node = new W.AudioWorkletNode(ctx, this.processor, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = (e) => this.onMessage(e.data);
      node.onprocessorerror = () => this.set('error', 'The engine stopped with an error. Reload the page to start again; your last saved patch is safe.');
      node.connect(ctx.destination);
      ctx.onstatechange = () => { if (this.state !== 'error' && this.state !== 'off') this.set(ctx.state === 'running' ? 'running' : ctx.state === 'interrupted' ? 'interrupted' : 'suspended'); };
      this.ctx = ctx; this.node = node;
      await ctx.resume();
      if (ctx.state !== 'running') throw new AudioStartError('blocked', 'The browser has not allowed sound yet. Press Power on (or any key) once more.');
      this.set('running');
    } catch (e) {
      this.set('error', e.message || String(e));
    }
    return this.state;
  }
  async suspend() { if (this.ctx && this.state === 'running') { await this.ctx.suspend(); this.set('suspended'); } return this.state; }
  async resume() { if (this.ctx) { await this.ctx.resume(); this.set(this.ctx.state === 'running' ? 'running' : 'suspended'); } return this.state; }
  async toggle() { return this.state === 'running' ? this.suspend() : this.start(); }
  async shutdown() {
    if (this.node) { try { this.node.port.postMessage({ type: 'shutdown' }); this.node.disconnect(); } catch { /* gone */ } }
    if (this.ctx) { try { await this.ctx.close(); } catch { /* gone */ } }
    this.ctx = null; this.node = null; this.set('off');
  }
  send(cmd) { if (this.node) this.node.port.postMessage(cmd); }
}

export class AudioStartError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}
