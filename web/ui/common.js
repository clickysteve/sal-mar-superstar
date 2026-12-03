// Shared UI helpers: the drawing theme (palette colours for the canvases), canvas scenes with
// hit testing, 1-bit lamps and marks, a small DOM builder and the window frame.
import { colours, isClassic } from '../app/palette.js';
import { getScale } from '../app/scale.js';

export const ON = 'ABCD';
export const AREAS = ['orch-a', 'orch-b', 'orch-c', 'orch-d'];

// The canvases draw in the palette's colours. In Classic (1-bit) every orchestra ink is black,
// so orchestras are also told apart by a mark shape (square, circle, diamond, triangle).
export const T = { ink: '#000', paper: '#fff', dim: '#000', act: '#000', sel: '#000', orch: ['#000', '#000', '#000', '#000'], ext: '#000', classic: true };
export function refreshTheme() {
  const c = colours();
  Object.assign(T, { ink: c.ink, paper: c.paper, dim: c.dim, act: c.activity, sel: c.selection, ext: c.ext, orch: AREAS.map((a) => c[a]), classic: isClassic() });
  patterns.clear();
}
export function alpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
// Ink faded towards the paper: structure lines and secondary text (CLATTER draws structure
// with ink at different opacities so it follows any palette).
export const faint = (a = 0.45) => alpha(T.ink, a);

// 1-bit fills for canvases: a 50 % dither and a diagonal hatch in a given colour.
const patterns = new Map();
export function fill(c, kind, color) {
  const key = `${kind}${color}`;
  if (!patterns.has(key)) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 4;
    const x = cv.getContext('2d');
    x.fillStyle = color;
    if (kind === 'grey') { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) x.fillRect(i, j, 1, 1); }
    else for (let i = 0; i < 4; i++) x.fillRect(3 - i, i, 1, 1);
    patterns.set(key, c.createPattern(cv, 'repeat'));
  }
  return patterns.get(key);
}

export const FONT = { text: '16px VT323', small: '14px VT323', head: '8px Silkscreen', big: '16px Tiny5' };

export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}

/** A window in the family style: a bold title in a tab with a slanted edge, then a body. */
export function mwin(title, { area, extra, flush, cls } = {}) {
  const titleEl = el('span', { class: 'title' }, title);
  const extraEl = el('span', { class: 'extra' }, extra || '');
  const body = el('div', { class: 'body' + (flush ? ' flush' : '') });
  const win = el('section', { class: 'mwin' + (cls ? ' ' + cls : ''), 'data-area': area || null, 'aria-label': typeof title === 'string' ? title : null },
    el('div', { class: 'titlebar' }, titleEl, el('span', { class: 'slant', 'aria-hidden': 'true' }), el('span', { class: 'fill' }), extraEl), body);
  return { win, body, titleEl, extraEl };
}

export const TAGS = { auth: 'AUTH', approx: 'APPROX', recon: 'RECON', inv: 'INV' };
export const TAG_HELP = {
  auth: 'AUTH: documented in Franco\'s 1974 thesis',
  approx: 'APPROX: the documented circuit, modelled in software',
  recon: 'RECON: reconstructed; the building block is documented, this detail is not',
  inv: 'INV: invented; not part of the historical instrument',
};
export function tag(kind, title) {
  const t = el('span', { class: `tag ${kind}`, title: `${TAG_HELP[kind]}${title ? `. ${title}` : ''}` });
  if (kind === 'inv') t.append(el('b', {}, TAGS[kind])); else t.append(TAGS[kind]);
  return t;
}

// A canvas that tracks its CSS width, the device pixel ratio and the interface scale.
// Drawing happens in logical pixels (CSS pixels / scale), so a layout written for 100 %
// grows with View ▸ Interface size.
export class Scene {
  constructor(parent, height, { onClick, aspect, label } = {}) {
    this.canvas = el('canvas', { class: 'scene', role: 'img', 'aria-label': label || '' });
    parent.append(this.canvas);
    this.height = height;
    this.aspect = aspect;
    this.ctx = this.canvas.getContext('2d');
    this.hits = [];
    this.w = 0; this.h = 0;
    const toLocal = (ev) => {
      const r = this.canvas.getBoundingClientRect();
      return [(ev.clientX - r.left) / this.k, (ev.clientY - r.top) / this.k];
    };
    this.canvas.addEventListener('pointerdown', (ev) => {
      const [x, y] = toLocal(ev);
      const hit = this.hitAt(x, y);
      if (hit) {
        hit.fn(x - hit.x, y - hit.y, hit, ev);
        if (hit.drag) { this.canvas.setPointerCapture(ev.pointerId); this.dragging = hit; }
      } else if (onClick) onClick(x, y, ev);
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      const [x, y] = toLocal(ev);
      if (this.dragging) { const h = this.dragging; h.fn(x - h.x, y - h.y, h, ev); return; }
      const h = this.hitAt(x, y);
      this.canvas.style.cursor = h ? 'pointer' : 'default';
      const tip = h && h.data && h.data.tip;
      if (tip !== this.lastTip) { this.lastTip = tip; if (tip) this.canvas.title = tip; else this.canvas.removeAttribute('title'); delete this.canvas.dataset.tip; }
    });
    const end = () => { if (this.dragging && this.onDragEnd) this.onDragEnd(); this.dragging = null; };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.k = 1;
  }
  hitAt(x, y) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
    }
    return null;
  }
  hit(x, y, w, h, fn, drag = false, data = null) { this.hits.push({ x, y, w, h, fn, drag, data }); }
  begin() {
    const dpr = window.devicePixelRatio || 1, k = getScale();
    const cssW = this.canvas.clientWidth || 600;
    const logicalW = cssW / k;
    const logicalH = this.aspect ? Math.round(logicalW * this.aspect) : this.height;
    const cssH = Math.round(logicalH * k);
    if (this.cw !== cssW || this.ch !== cssH || this.dpr !== dpr || this.k !== k) {
      this.cw = cssW; this.ch = cssH; this.dpr = dpr; this.k = k;
      this.canvas.style.height = cssH + 'px';
      this.canvas.width = Math.round(cssW * dpr);
      this.canvas.height = Math.round(cssH * dpr);
    }
    this.w = logicalW; this.h = logicalH;
    const c = this.ctx;
    c.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
    c.fillStyle = T.paper;
    c.fillRect(0, 0, this.w, this.h);
    c.font = FONT.text;
    c.textBaseline = 'middle';
    c.lineWidth = 1;
    c.setLineDash([]);
    this.hits = [];
    return c;
  }
}

// A 1-bit lamp: an ink frame, filled with the colour when lit (or a dither for "weak" bits).
export function lamp(c, x, y, s, on, color = T.ink, flash = false, style = 'solid') {
  c.fillStyle = T.paper; c.fillRect(x, y, s, s);
  c.strokeStyle = T.ink; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
  if (on) { c.fillStyle = style === 'grey' ? fill(c, 'grey', color) : color; c.fillRect(x + 2, y + 2, s - 4, s - 4); }
  if (flash) { c.strokeStyle = T.act; c.lineWidth = 2; c.strokeRect(x - 1.5, y - 1.5, s + 3, s + 3); c.lineWidth = 1; }
}

// The orchestra's mark: square, circle, diamond or triangle.
export function mark(c, o, x, y, r, color = T.orch[o], filled = true) {
  c.beginPath();
  if (o === 0) c.rect(x - r, y - r, 2 * r, 2 * r);
  else if (o === 1) c.arc(x, y, r, 0, Math.PI * 2);
  else if (o === 2) { c.moveTo(x, y - r * 1.25); c.lineTo(x + r * 1.25, y); c.lineTo(x, y + r * 1.25); c.lineTo(x - r * 1.25, y); c.closePath(); }
  else { c.moveTo(x, y - r * 1.2); c.lineTo(x + r * 1.15, y + r); c.lineTo(x - r * 1.15, y + r); c.closePath(); }
  if (filled) { c.fillStyle = color; c.fill(); } else { c.strokeStyle = color; c.stroke(); }
}

export function text(c, s, x, y, color = T.ink, align = 'left', font = null) {
  if (font) c.font = font;
  c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y);
  if (font) c.font = FONT.text;
}
export function head(c, s, x, y, color = T.ink, align = 'left') { text(c, s.toUpperCase(), x, y, color, align, FONT.head); }

const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function noteName(f) {
  if (!(f > 0)) return '-';
  const m = 69 + 12 * Math.log2(f / 440);
  const n = Math.round(m);
  const cents = Math.round((m - n) * 100);
  return `${NOTE[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}${cents ? (cents > 0 ? '+' : '') + cents : ''}`;
}
export function fmtHz(f) {
  if (f >= 1000) return (f / 1000).toFixed(2) + 'k';
  if (f >= 100) return f.toFixed(0);
  if (f >= 10) return f.toFixed(1);
  return f.toFixed(2);
}
export function bitsOf(v, n) {
  const out = [];
  for (let b = n - 1; b >= 0; b--) out.push((v >> b) & 1);
  return out;
}
