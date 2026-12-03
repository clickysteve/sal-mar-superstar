// Application preferences: interface settings kept in this browser (localStorage), never part
// of a patch. Same rule as the other Slop Factory applications: a preference changes how the
// application looks or behaves, a patch changes the music. Storage can be missing (private
// windows, blocked site data); everything then works with the defaults and nothing is kept.
const PREFIX = 'salmar.';

export const DEFAULTS = {
  uiScale: 1,
  tips: true,
  introSeen: false,
  zoom: 'supervisor',
  o: 0,
  octave: 0,
  midiInput: 'all',
  exportSeconds: 30,
};

export function storage(win = globalThis) {
  try {
    const s = win.localStorage;
    const k = PREFIX + '__probe';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

export class Prefs {
  constructor(store = storage()) {
    this.store = store;
    this.values = { ...DEFAULTS };
    for (const k of Object.keys(DEFAULTS)) {
      const v = this.read(k);
      if (v !== undefined && typeof v === typeof DEFAULTS[k]) this.values[k] = v;
    }
  }
  get persistent() { return !!this.store; }
  read(k) {
    try { const v = this.store && this.store.getItem(PREFIX + k); return v == null ? undefined : JSON.parse(v); } catch { return undefined; }
  }
  write(k, v) {
    try { if (this.store) this.store.setItem(PREFIX + k, JSON.stringify(v)); return !!this.store; } catch { return false; }
  }
  get(k) { return this.values[k]; }
  set(k, v) { this.values[k] = v; this.write(k, v); }

  // Patches stored in this browser, by name (the key predates this module: kept so stored
  // patches survive the update).
  slots() { const s = this.read('slots'); return s && typeof s === 'object' ? s : {}; }
  storeSlot(name, patch) { const s = this.slots(); s[name] = patch; return this.write('slots', s); }
  deleteSlot(name) { const s = this.slots(); delete s[name]; return this.write('slots', s); }
}
