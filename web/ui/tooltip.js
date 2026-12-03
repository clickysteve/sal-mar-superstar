// Tooltips in the family style (emmm, CLATTER): a framed box in IBM Plex Sans after a short
// hover, instead of the browser's own. Any element with a title (or data-tip) gets one; the
// title moves to data-tip so the browser does not show its own as well. Canvases set their
// title per hit area as the pointer moves (ui/common.js Scene). View ▸ Show tips turns them off.
let enabled = true;
let box = null, timer = 0, target = null;

export function setTipsEnabled(on) { enabled = !!on; if (!on) hide(); }

function tipOf(el) {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    if (e.hasAttribute && e.hasAttribute('title')) {
      const t = e.getAttribute('title');
      e.removeAttribute('title');
      if (t) e.dataset.tip = t;
    }
    if (e.dataset && e.dataset.tip) return e;
  }
  return null;
}
function hide() { clearTimeout(timer); timer = 0; target = null; if (box) box.hidden = true; }
function show(el, x, y) {
  if (!box) { box = document.createElement('div'); box.className = 'mtip'; box.setAttribute('role', 'tooltip'); document.body.append(box); }
  box.textContent = el.dataset.tip;
  box.hidden = false;
  const r = box.getBoundingClientRect();
  const W = window.innerWidth, H = window.innerHeight;
  let left = x + 14, top = y + 18;
  if (left + r.width > W - 6) left = Math.max(6, W - r.width - 6);
  if (top + r.height > H - 6) top = Math.max(6, y - r.height - 10);
  box.style.left = `${left}px`; box.style.top = `${top}px`;
}

export function initTooltips() {
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const el = tipOf(e.target);
    if (el !== target || (el && box && !box.hidden && box.textContent !== el.dataset.tip)) {
      hide();
      target = el;
      if (el && enabled) { const { clientX: x, clientY: y } = e; timer = setTimeout(() => { if (target === el && el.isConnected) show(el, x, y); }, 550); }
    }
  }, { passive: true });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
  window.addEventListener('blur', hide);
}
