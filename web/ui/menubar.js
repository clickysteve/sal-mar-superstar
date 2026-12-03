// The menu bar (emmm): titles across the top, dropdowns with checked items and key labels,
// submenus, a status area at the right. Click a title to open it; while one is open, moving
// to another title opens that one. Up and Down move through the items, Return chooses one,
// Right opens a submenu, Left or Esc closes.
//
// An item is { label, key, checked, disabled, action, sub: () => items } or '-' for a line.
import { el } from './common.js';

export class MenuBar {
  constructor(root, menus, status) {
    this.root = root; this.menus = menus; this.openMenu = null; this.panels = [];
    root.setAttribute('role', 'menubar');
    this.titles = menus.map((m, i) => {
      const t = el('div', { class: 'menu' + (m.cls ? ' ' + m.cls : ''), role: 'menuitem', tabindex: '0', 'aria-haspopup': 'true', 'aria-label': m.aria || null },
        ...(m.title ? [m.title] : [m.label]));
      t.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.openMenu === i) this.close(); else this.open(i); });
      t.addEventListener('pointerenter', () => { if (this.openMenu != null && this.openMenu !== i) this.open(i); });
      t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); this.open(i, true); } });
      root.append(t);
      return t;
    });
    if (status) root.append(status);
    document.addEventListener('pointerdown', (e) => { if (this.openMenu != null && !e.target.closest('.dropdown') && !e.target.closest('#menubar .menu')) this.close(); }, true);
    document.addEventListener('keydown', (e) => this.onKey(e), true);
    window.addEventListener('resize', () => this.close());
    window.addEventListener('blur', () => this.close());
  }
  get isOpen() { return this.openMenu != null; }

  open(i, focusFirst = false) {
    this.close();
    this.openMenu = i;
    const t = this.titles[i];
    t.classList.add('open');
    t.setAttribute('aria-expanded', 'true');
    const r = t.getBoundingClientRect();
    this.panel(this.menus[i].items(), r.left, r.bottom, 0, focusFirst);
  }

  panel(items, x, y, depth, hotFirst = false) {
    this.panels.splice(depth).forEach((p) => p.el.remove());
    const box = el('div', { class: 'dropdown', role: 'menu' });
    const rows = [];
    for (const it of items) {
      if (it === '-') { box.append(el('div', { class: 'sep', role: 'separator' })); continue; }
      const row = el('div', {
        class: 'item' + (it.checked ? ' checked' : '') + (it.disabled ? ' disabled' : ''),
        role: it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem',
        'aria-checked': it.checked !== undefined ? String(!!it.checked) : null,
        'aria-disabled': it.disabled ? 'true' : null,
        title: it.tip || null,
      }, el('span', {}, it.label), el('span', { class: 'key' }, it.sub ? '▸' : it.key || ''));
      row.addEventListener('pointerenter', () => this.hot(depth, rows.indexOf(entry), true));
      row.addEventListener('click', (e) => { e.stopPropagation(); this.choose(entry, depth); });
      const entry = { it, row };
      rows.push(entry);
      box.append(row);
    }
    document.body.append(box);
    const r = box.getBoundingClientRect();
    const W = window.innerWidth, H = window.innerHeight;
    box.style.left = `${Math.max(0, Math.min(x, W - r.width - 2))}px`;
    box.style.top = `${Math.max(0, Math.min(y, H - r.height - 2))}px`;
    if (r.height > H - 4) { box.style.top = '0px'; box.style.maxHeight = `${H}px`; box.style.overflowY = 'auto'; }
    const p = { el: box, rows, hot: -1 };
    this.panels[depth] = p;
    if (hotFirst) this.hot(depth, rows.findIndex((e) => !e.it.disabled), false);
    return p;
  }

  hot(depth, i, fromPointer) {
    const p = this.panels[depth];
    if (!p) return;
    p.rows.forEach((e, k) => e.row.classList.toggle('hot', k === i));
    p.hot = i;
    const e = p.rows[i];
    if (fromPointer) {
      if (e && e.it.sub && !e.it.disabled) { const r = e.row.getBoundingClientRect(); this.panel(e.it.sub(), r.right - 4, r.top - 3, depth + 1); }
      else this.panels.splice(depth + 1).forEach((q) => q.el.remove());
    }
  }

  choose(entry, depth) {
    const { it, row } = entry;
    if (it.disabled) return;
    if (it.sub) { const r = row.getBoundingClientRect(); this.panel(it.sub(), r.right - 4, r.top - 3, depth + 1, true); return; }
    this.close();
    if (it.action) it.action();
  }

  close() {
    this.panels.splice(0).forEach((p) => p.el.remove());
    if (this.openMenu != null) { this.titles[this.openMenu].classList.remove('open'); this.titles[this.openMenu].removeAttribute('aria-expanded'); }
    this.openMenu = null;
  }

  onKey(e) {
    if (this.openMenu == null) return;
    const depth = this.panels.length - 1, p = this.panels[depth];
    const move = (d) => {
      const n = p.rows.length;
      let i = p.hot;
      for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!p.rows[i].it.disabled) break; }
      this.hot(depth, i, false);
    };
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    switch (e.key) {
      case 'Escape': stop(); if (depth > 0) this.panels.pop().el.remove(); else this.close(); break;
      case 'ArrowDown': stop(); move(1); break;
      case 'ArrowUp': stop(); move(-1); break;
      case 'ArrowRight': stop(); if (p.rows[p.hot] && p.rows[p.hot].it.sub) this.choose(p.rows[p.hot], depth); else this.open((this.openMenu + 1) % this.menus.length, true); break;
      case 'ArrowLeft': stop(); if (depth > 0) this.panels.pop().el.remove(); else this.open((this.openMenu + this.menus.length - 1) % this.menus.length, true); break;
      case 'Enter': case ' ': stop(); if (p.rows[p.hot]) this.choose(p.rows[p.hot], depth); break;
      default: if (!e.metaKey && !e.ctrlKey && !e.altKey) stop(); // typing does not reach the machine while a menu is open
    }
  }
}
