// The help windows: the introduction (also the first-run guide), keyboard shortcuts,
// the authenticity labels and About. Short, in the family's dialog style.
import { el, tag, TAG_HELP } from './common.js';
import { dialog } from './dialogs.js';
import { KEYS, NOTE_ROWS, chordLabel } from '../app/keys.js';
import { CC_MAP } from '../engine/midi.js';

const p = (...k) => el('p', {}, ...k);
const h3 = (t) => el('h3', {}, t);

export const LEVELS = [
  ['supervisor', 'Supervisor', 'The whole machine: the clock hierarchy, which clocks follow which, and the ring of 24 loudspeakers.'],
  ['panel', 'Orchestra', 'The time-shared touch-switch panel of one orchestra, with its clock and macro generator.'],
  ['sequence', 'Sequence', 'The shift registers and recirculating memories that make the micro sequences.'],
  ['sound', 'Sound', 'One voice\'s signal chain, from waveshape memories to the loudspeakers.'],
];

/** The introduction. Resolves 'power', 'keys' or false. */
export function introDialog({ powered, showAtStart, onShowAtStart }) {
  const chk = el('input', { type: 'checkbox', checked: showAtStart, onchange: (e) => onShowAtStart(e.target.checked) });
  return dialog({
    title: 'SAL-MAR SUPERSTAR', width: 720, label: 'Introduction',
    body: [
      p('A playable reconstruction of the ', el('b', {}, 'Sal-Mar Construction'), ', built at the University of Illinois between 1969 and 1972 by the composer Salvatore Martirano with Sergio Franco, Richard Borovec and James Divilbiss.'),
      h3('WHY IT IS UNUSUAL'),
      p('It was not a synthesizer with a keyboard. It was a composing machine: four orchestras of analogue voices, programmed by digital logic, sounding through 24 loudspeakers around the hall. Martirano did not play notes on it. He touched switches that changed the rules, and the machine composed inside them.'),
      h3('WHY IT PLAYS BY ITSELF'),
      p('Shift registers with feedback make sequences; those sequences rewrite other sequences; a supervisor decides which clocks follow which. Power it on and it starts at once. Leave it alone and it keeps going. That is the instrument working, not a demo.'),
      h3('HOW YOU STEER IT'),
      el('ul', {},
        el('li', {}, 'Click a lamp to flip a bit. Set a field to ', el('b', {}, 'A'), ' and the machine rewrites it; set it to ', el('b', {}, 'M'), ' and it is yours.'),
        el('li', {}, 'The letter keys (Z to M, Q to I) and MIDI notes give the orchestra on the panel ', el('i', {}, 'macro information'), ': they transpose it and restart its phrases. They do not play notes.'),
        el('li', {}, '← → choose the orchestra. ↑ ↓ move between the four levels. Space switches the sound on and off. ⌘Z undoes your edits, never the machine\'s.')),
      h3('THE FOUR LEVELS'),
      el('div', { class: 'levels' }, LEVELS.map(([, name, text], i) => el('div', {}, el('span', { class: 'n' }, `${i + 1}`), el('b', {}, name.toUpperCase()), el('span', {}, text)))),
      p('Small labels say how much of each part is documented: ', tag('auth'), ' in the thesis, ', tag('approx'), ' modelled, ', tag('recon'), ' reconstructed, ', tag('inv'), ' invented. The experimental extensions (Options ▸ Extensions) are kept apart from the historical instrument.'),
    ],
    left: el('label', {}, chk, 'Show at start'),
    buttons: powered
      ? [{ label: 'Keyboard Shortcuts', value: 'keys' }, { label: 'Close', value: false, default: true, cancel: true }]
      : [{ label: 'Keyboard Shortcuts', value: 'keys' }, { label: 'Not Now', value: false, cancel: true }, { label: 'Power On', value: 'power', default: true }],
  });
}

export function keysDialog() {
  const groups = {};
  for (const k of KEYS) (groups[k.group] ??= []).push(k);
  const rows = [];
  for (const [g, ks] of Object.entries(groups)) {
    rows.push(el('tr', {}, el('td', { colspan: 2 }, el('h3', {}, g.toUpperCase()))));
    for (const k of ks) rows.push(el('tr', {}, el('td', { class: 'k' }, k.keys.map((c) => chordLabel(c)).join('  ')), el('td', {}, k.label)));
  }
  return dialog({
    title: 'KEYBOARD SHORTCUTS', width: 640, label: 'Keyboard shortcuts',
    body: [
      el('table', {}, el('tbody', {}, rows)),
      h3('MACRO KEYS'),
      p(el('span', { class: 'fine' }, NOTE_ROWS), el('br'), 'Two rows of keys, as on a tracker, C3 to C5 ([ and ] shift the octave). They give the orchestra on the panel macro information: transposition and phrase restarts. The Sal-Mar Construction had no keyboard; this mapping is ', tag('recon'), '.'),
      h3('MIDI'),
      p('MIDI ▸ Input chooses a port (or all of them). Channels 1 to 4 address orchestras A to D; any other channel, the orchestra on the panel. Notes are macro information, like the keys; pitch bend transposes ± 2 semitones.'),
      el('table', {}, el('tbody', {}, Object.entries(CC_MAP).map(([cc, m]) => el('tr', {}, el('td', { class: 'k' }, `CC ${cc}`), el('td', {}, m.label))))),
    ],
  });
}

export function legendDialog() {
  return dialog({
    title: 'AUTHENTICITY LABELS', width: 560,
    body: [
      p('Every part of the interface is labelled with how much of it comes from the documents (Franco\'s 1974 thesis and the published descriptions). The labels differ in fill and outline as well as colour.'),
      el('table', {}, el('tbody', {}, ['auth', 'approx', 'recon', 'inv'].map((k) => el('tr', {}, el('td', {}, tag(k)), el('td', {}, TAG_HELP[k].replace(/^[A-Z]+: /, '')))))),
      p('The experimental extensions are all invented. They live in their own hatched strip and are off unless you switch them on; a patch saved with them off does not contain them.'),
    ],
  });
}

export function aboutDialog() {
  return dialog({
    title: 'ABOUT', width: 520,
    body: [
      el('p', {}, el('b', {}, 'Sal-Mar Superstar'), ', a software reconstruction of the Sal-Mar Construction (Martirano, Franco, Borovec, Divilbiss; University of Illinois, 1969 to 1972), after Sergio Franco\'s 1974 thesis on its hardware. The name tips its hat to Har Mar Superstar.'),
      p('One of the Slop Factory\'s instruments. Colour palettes and WAV export come from Slop Factory Core (MIT licence). Typefaces: Tiny5, Silkscreen, VT323 and IBM Plex Sans (SIL Open Font Licence).'),
      p('The research notes, the reconstruction decisions and the validation are in the project\'s docs folder.'),
    ],
  });
}
