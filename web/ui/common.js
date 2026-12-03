// Shared UI helpers: colours, canvas setup, hit testing, small DOM builder.
export const OC = ['#ffb000', '#33d6ff', '#ff4d8a', '#66ee88'];
export const ON = 'ABCD';
export const INK = '#d9dde3', DIM = '#7c8592', FAINT = '#444b56', LINE = '#2a303a', OFF = '#23272e', WARN = '#ff5a36';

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

export const TAGS = { auth: 'AUTH', approx: 'APPROX', recon: 'RECON', inv: 'INV' };
export function tag(kind, title) {
  return el('span', { class: `tag ${kind}`, title: title || '' }, TAGS[kind]);
}

// A canvas that tracks its CSS width and the device pixel ratio. draw(ctx, w, h)
// works in CSS pixels.
export class Scene {
  constructor(parent, height, { onClick, onDrag, aspect } = {}) {
    this.canvas = el('canvas', { class: 'scene' });
    parent.append(this.canvas);
    this.height = height;
    this.aspect = aspect;
    this.ctx = this.canvas.getContext('2d');
    this.hits = [];
    this.w = 0; this.h = 0;
    const toLocal = (ev) => {
      const r = this.canvas.getBoundingClientRect();
      return [ev.clientX - r.left, ev.clientY - r.top];
    };
    this.canvas.addEventListener('pointerdown', (ev) => {
      const [x, y] = toLocal(ev);
      const hit = this.hitAt(x, y);
      if (hit) {
        hit.fn(x - hit.x, y - hit.y, hit, ev);
        if (hit.drag) {
          this.canvas.setPointerCapture(ev.pointerId);
          this.dragging = hit;
        }
      } else if (onClick) onClick(x, y, ev);
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      const [x, y] = toLocal(ev);
      if (this.dragging) { const h = this.dragging; h.fn(x - h.x, y - h.y, h, ev); return; }
      this.canvas.style.cursor = this.hitAt(x, y) ? 'pointer' : 'default';
      if (onDrag) onDrag(x, y, ev);
    });
    const end = () => { this.dragging = null; };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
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
    const dpr = window.devicePixelRatio || 1;
    const cssW = this.canvas.clientWidth || 600;
    const cssH = this.aspect ? Math.round(cssW * this.aspect) : this.height;
    if (this.w !== cssW || this.h !== cssH || this.dpr !== dpr) {
      this.w = cssW; this.h = cssH; this.dpr = dpr;
      this.canvas.style.height = cssH + 'px';
      this.canvas.width = Math.round(cssW * dpr);
      this.canvas.height = Math.round(cssH * dpr);
    }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    c.font = '11px ui-monospace, Menlo, Consolas, monospace';
    c.textBaseline = 'middle';
    this.hits = [];
    return c;
  }
}

export function lamp(c, x, y, s, on, color, glow = true) {
  c.fillStyle = on ? color : OFF;
  if (on && glow) { c.shadowColor = color; c.shadowBlur = 8; }
  c.fillRect(x, y, s, s);
  c.shadowBlur = 0;
}

export function text(c, s, x, y, color = DIM, align = 'left') {
  c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y);
}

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

export function storage() {
  try {
    const k = '__salmar_probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return null;
  }
}
