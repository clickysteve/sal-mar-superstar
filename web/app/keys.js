// Keyboard commands: one table for the dispatcher, the menus' key labels, tooltips and the
// Keyboard Shortcuts window (the emmm convention). Plain keys belong to performance, as in
// emmm: the two letter rows give the machine macro information (they steer it; they do not
// play notes), and the arrows move around it. Application commands use a modifier:
// ⌘ (Ctrl on Windows and Linux) for document and editing commands, ⌥ (Alt) for windows,
// matched by physical key (KeyboardEvent.code) so ⌥H works although the Mac types "˙".
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

const c = (key, m = {}) => ({ key, ...m });
const mod = (key, m = {}) => c(key, { mod: true, ...m });
const alt = (key, m = {}) => c(key, { alt: true, ...m });

export const KEYS = [
  { id: 'audio', label: 'Audio on / off (the machine keeps its place)', group: 'Machine', keys: [c(' ')], noRepeat: true },
  { id: 'panic', label: 'Panic: clear key transpositions and direct play (Esc first closes a menu or dialog)', group: 'Machine', keys: [c('Escape')] },
  { id: 'prevOrch', label: 'Previous orchestra on the panel', group: 'Machine', keys: [c('ArrowLeft')] },
  { id: 'nextOrch', label: 'Next orchestra on the panel', group: 'Machine', keys: [c('ArrowRight')] },
  { id: 'zoomOut', label: 'Zoom out (Sound, Sequence, Orchestra, Supervisor)', group: 'Machine', keys: [c('ArrowUp')] },
  { id: 'zoomIn', label: 'Zoom in (Supervisor, Orchestra, Sequence, Sound)', group: 'Machine', keys: [c('ArrowDown')] },
  { id: 'octDown', label: 'Macro keyboard octave down', group: 'Machine', keys: [c('BracketLeft')] },
  { id: 'octUp', label: 'Macro keyboard octave up', group: 'Machine', keys: [c('BracketRight')] },
  { id: 'open', label: 'Open patch…', group: 'File', keys: [mod('KeyO')] },
  { id: 'save', label: 'Save patch', group: 'File', keys: [mod('KeyS')] },
  { id: 'exportWav', label: 'Export WAV…', group: 'File', keys: [mod('KeyE')] },
  { id: 'undo', label: 'Undo', group: 'Edit', keys: [mod('KeyZ')] },
  { id: 'redo', label: 'Redo', group: 'Edit', keys: [mod('KeyZ', { shift: true }), mod('KeyY')] },
  { id: 'extensions', label: 'Experimental extensions on / off', group: 'Options', keys: [alt('KeyX')] },
  { id: 'fullScreen', label: 'Full screen', group: 'View', keys: [alt('Enter')] },
  { id: 'shortcuts', label: 'Keyboard shortcuts', group: 'Help', keys: [alt('KeyH'), c('?', { shift: true })] },
  { id: 'intro', label: 'Introduction', group: 'Help', keys: [alt('KeyI')] },
];

// The note keys (two rows, as on a tracker): steering, not playing.
export const NOTE_ROWS = 'Z S X D C V G B H N J M , / Q 2 W 3 E R 5 T 6 Y 7 U I';

const NAMED = { ' ': 'Space', Escape: 'Esc', Enter: '↩', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', BracketLeft: '[', BracketRight: ']', '?': '?' };
export function chordLabel(ch, mac = IS_MAC) {
  const k = NAMED[ch.key] ?? ch.key.replace(/^Key/, '').replace(/^Digit/, '');
  if (ch.key === '?') return '?';
  const m = [ch.mod ? (mac ? '⌘' : 'Ctrl+') : '', ch.alt ? (mac ? '⌥' : 'Alt+') : '', ch.shift ? (mac ? '⇧' : 'Shift+') : ''];
  return mac ? m[2] + m[1] + m[0] + k : m[0] + m[1] + m[2] + k;
}
export const keyLabel = (id) => { const d = KEYS.find((k) => k.id === id); return d ? chordLabel(d.keys[0]) : ''; };

export function matches(e, ch, mac = IS_MAC) {
  const modDown = mac ? e.metaKey : e.ctrlKey;
  if (ch.key === '?') return e.key === '?' && !modDown && !e.altKey;
  const code = /^(Key|Digit|Bracket)/.test(ch.key) || ch.key === 'Enter' ? e.code || e.key : e.key;
  return code === ch.key && !!ch.mod === modDown && !!ch.alt === e.altKey && !!ch.shift === e.shiftKey && !(mac ? e.ctrlKey : e.metaKey);
}
export function findKey(e, mac = IS_MAC) { return KEYS.find((d) => d.keys.some((ch) => matches(e, ch, mac))); }
