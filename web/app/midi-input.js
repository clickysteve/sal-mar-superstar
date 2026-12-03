// Web MIDI input with port selection and hot-plug. Its port objects have the shape of Slop
// Factory Core's MIDI interfaces (MidiPortInfo, MidiInputPort in @slopfactory/core/midi),
// which Core defines but does not implement yet; this is a small implementation of the input
// half for an application that only listens. Messages are passed on as raw bytes; the
// Sal-Mar mapping (engine/midi.js) decides what they mean.
export class MidiInput {
  constructor({ nav = globalThis.navigator, onMessage = () => {}, onChange = () => {} } = {}) {
    this.nav = nav; this.onMessage = onMessage; this.onChange = onChange;
    this.access = null;
    this.state = nav && nav.requestMIDIAccess ? 'off' : 'unsupported'; // off | pending | ready | denied | unsupported
    this.selected = 'all';
    this.error = '';
    this.bound = new Map();
  }
  get supported() { return this.state !== 'unsupported'; }

  async enable() {
    if (!this.supported || this.state === 'ready') return this.state;
    this.state = 'pending'; this.onChange(this);
    try {
      this.access = await this.nav.requestMIDIAccess({ sysex: false });
      this.state = 'ready';
      this.access.onstatechange = () => { this.bind(); this.onChange(this); };
      this.bind();
    } catch (err) {
      this.state = 'denied';
      this.error = (err && err.message) || String(err);
    }
    this.onChange(this);
    return this.state;
  }

  /** MidiPortInfo[] */
  ports() {
    if (!this.access) return [];
    return [...this.access.inputs.values()].map((p) => ({ id: p.id, name: p.name || p.id, manufacturer: p.manufacturer || undefined, connected: p.state !== 'disconnected' }));
  }

  select(id) { this.selected = id || 'all'; this.bind(); this.onChange(this); }

  bind() {
    if (!this.access) return;
    for (const p of this.access.inputs.values()) {
      const want = p.state !== 'disconnected' && (this.selected === 'all' || this.selected === p.id);
      if (want && !this.bound.has(p.id)) {
        p.onmidimessage = (ev) => this.onMessage(ev.data, ev.timeStamp, p.id);
        this.bound.set(p.id, p);
      } else if (!want && this.bound.has(p.id)) {
        p.onmidimessage = null;
        this.bound.delete(p.id);
      }
    }
  }

  /** A MidiInputPort for one port (Core's interface shape). */
  port(id) {
    const p = this.access && this.access.inputs.get(id);
    if (!p) return null;
    return { id: p.id, name: p.name || p.id, listen: (handler) => { const f = (ev) => handler(ev.data, ev.timeStamp); p.addEventListener('midimessage', f); return () => p.removeEventListener('midimessage', f); } };
  }

  status() {
    if (this.state === 'unsupported') return 'NO WEB MIDI';
    if (this.state === 'denied') return 'MIDI BLOCKED';
    if (this.state !== 'ready') return 'MIDI OFF';
    const n = this.bound.size;
    return n ? `MIDI IN ${n}` : 'MIDI: NO INPUT';
  }
}
