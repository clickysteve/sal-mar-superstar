// Interface scale: one factor (View ▸ Interface size, kept as a preference) multiplies the
// type and control sizes, as in CLATTER. The stylesheet uses var(--px) and the named tokens;
// canvases draw in logical pixels and are scaled by the same factor (ui/common.js Scene).
// Layout breakpoints compare the window width divided by the scale, so a larger interface
// re-flows as a narrower window would.
export const SCALES = [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
export const DEFAULT_SCALE = 1;
export const BREAKPOINTS = [700, 900, 1100, 1300];

const TOKENS = { fs: 16, 'fs-2': 18, 'fs-prose': 15, 'fs-tip': 14, 'fs-lg': 24, 'ctl-h': 28, gap: 8, pad: 10 };
let current = DEFAULT_SCALE;
const listeners = new Set();

export function snapScale(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_SCALE;
  return SCALES.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), SCALES[0]);
}
export const getScale = () => current;
export const scaleLabel = (s) => `${Math.round(s * 100)}%`;

function breakpoints() {
  const w = window.innerWidth / current;
  for (const b of BREAKPOINTS) document.documentElement.classList.toggle(`lt-${b}`, w < b);
}
function apply() {
  const r = document.documentElement.style;
  r.setProperty('--px', `${current}px`);
  r.setProperty('--u', `${Math.max(1, Math.round(2 * current))}px`);
  for (const [k, v] of Object.entries(TOKENS)) r.setProperty(`--${k}`, `${Math.max(1, Math.round(v * current))}px`);
  breakpoints();
}
export function setScale(v) {
  current = snapScale(v);
  apply();
  for (const f of listeners) f(current);
  return current;
}
export function initScale(v) {
  current = snapScale(v);
  apply();
  window.addEventListener('resize', breakpoints);
}
export const onScale = (f) => listeners.add(f);
