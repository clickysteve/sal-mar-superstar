// Colour palettes on Slop Factory Core's palette system (@slopfactory/core/palette), as in
// emmm and CLATTER: the shared roles plus Sal-Mar Superstar's own. Each orchestra is an area
// role (its windows and drawings take their own ink), the extensions have theirs, and the
// four authenticity labels each have a colour. Classic, the 1-bit black and white of the
// family, is the default; in it the orchestras are told apart by letter and mark shape, and
// the labels by fill pattern, so nothing depends on colour. Purely cosmetic.
import { ATARI, DARK, SHARED_PRESETS, SHARED_ROLES, PaletteLibrary, applyPalette, completeColors } from '@slopfactory/core/palette';

const area = (id, label, help) => ({ id, label, help, css: `--area-${id}`, area: true, from: 'ink', contrast: 3 });
const role = (id, label, help) => ({ id, label, help, css: `--${id}`, from: 'ink', contrast: 2 });

export const ORCH_AREAS = ['orch-a', 'orch-b', 'orch-c', 'orch-d'];

export const SALMAR_ROLES = [
  ...SHARED_ROLES,
  area('orch-a', 'Orchestra A', 'orchestra A: its panel, voices, lanes and marks'),
  area('orch-b', 'Orchestra B', 'orchestra B'),
  area('orch-c', 'Orchestra C', 'orchestra C'),
  area('orch-d', 'Orchestra D', 'orchestra D'),
  area('ext', 'Extensions', 'the experimental extensions (invented, not historical)'),
  role('tag-auth', 'AUTH label', 'documented in the thesis'),
  role('tag-approx', 'APPROX label', 'modelled'),
  role('tag-recon', 'RECON label', 'reconstructed'),
  role('tag-inv', 'INV label', 'invented'),
];

/** Warm paper with an ink per orchestra (the family's "Colour"). */
export const COLOUR = {
  id: 'colour', name: 'Colour', builtIn: true,
  colors: {
    desktop: '#23303a', paper: '#fbf8ef', ink: '#202020', dim: '#8c8576', activity: '#d0372a', selection: '#2b78c9',
    'orch-a': '#a94f12', 'orch-b': '#1d6a86', 'orch-c': '#8a2f5e', 'orch-d': '#2c7149', ext: '#8d2fa3',
    'tag-auth': '#2c7149', 'tag-approx': '#1d6a86', 'tag-recon': '#a94f12', 'tag-inv': '#8a2f5e',
  },
};

/** The lamp colours of the first Sal-Mar Superstar interface, on a dark panel. */
export const LAMPS = {
  id: 'lamps', name: 'Lamps', builtIn: true,
  colors: {
    desktop: '#000000', paper: '#15181d', ink: '#d9dde3', dim: '#7c8592', activity: '#ff5a36', selection: '#ffb000',
    'orch-a': '#ffb000', 'orch-b': '#33d6ff', 'orch-c': '#ff4d8a', 'orch-d': '#66ee88', ext: '#ff4d8a',
    'tag-auth': '#66ee88', 'tag-approx': '#33d6ff', 'tag-recon': '#ffb000', 'tag-inv': '#ff4d8a',
  },
};

export const PALETTE_CONFIG = {
  app: 'salmar',
  roles: SALMAR_ROLES,
  builtIns: [{ ...ATARI, name: 'Classic' }, DARK, COLOUR, LAMPS, ...SHARED_PRESETS.filter((p) => p.id !== ATARI.id && p.id !== DARK.id)],
  accept: ['emmm-palette', 'clatter-palette', 'breakery-palette', 'downbeat-palette', 'anvil-palette', 'goodbits-palette'],
};

let lib = null;
export function palettes() { lib ??= new PaletteLibrary(PALETTE_CONFIG); return lib; }
export function applySelectedPalette() { applyPalette(PALETTE_CONFIG, palettes().selected.colors); }
/** The complete current colours, for canvas drawing. */
export function colours() { return completeColors(PALETTE_CONFIG, palettes().selected.colors); }
export function isClassic() { return palettes().selected.id === PALETTE_CONFIG.builtIns[0].id; }
