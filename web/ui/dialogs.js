// Modal dialogs in the family style (emmm): a framed box on a dithered veil, the default
// button ringed. Return chooses the default button and Esc the cancel button, as on the
// Macintosh. Used for every question and message, so the page never falls back to the
// browser's own prompt() or alert().
import { el } from './common.js';

const open = [];
export const dialogOpen = () => open.length > 0;

/**
 * dialog({ title, body, buttons, width, left, onOpen }) → Promise of the chosen button's value.
 * buttons: [{ label, value, default, cancel }], last is rightmost. body: nodes or a string.
 */
export function dialog({ title, body = [], buttons = [{ label: 'OK', value: true, default: true, cancel: true }], width = 520, left = null, onOpen, label } = {}) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const box = el('div', { class: 'mdialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': label || title || 'dialog', style: `--w:${width}` });
    if (title) box.append(el('h2', {}, title));
    box.append(...(Array.isArray(body) ? body : [typeof body === 'string' ? el('p', {}, body) : body]));
    const row = el('div', { class: 'btnrow' });
    if (left) row.append(el('span', { class: 'left' }, left));
    const finish = (v) => {
      veil.remove();
      document.removeEventListener('keydown', onKey, true);
      open.splice(open.indexOf(api), 1);
      if (prevFocus && prevFocus.focus && prevFocus.isConnected) prevFocus.focus();
      resolve(v);
    };
    let def = null, cancel = null;
    for (const b of buttons) {
      const btn = el('button', { class: 'mbutton' + (b.default ? ' default' : ''), type: 'button', onclick: () => finish(typeof b.value === 'function' ? b.value() : b.value) }, b.label);
      if (b.default) def = { b, btn };
      if (b.cancel) cancel = { b, btn };
      row.append(btn);
    }
    if (buttons.length) box.append(row);
    const veil = el('div', { class: 'veil' }, box);
    const onKey = (e) => {
      if (open[open.length - 1] !== api) return;
      if (e.key === 'Escape' && cancel) { e.preventDefault(); e.stopPropagation(); finish(typeof cancel.b.value === 'function' ? cancel.b.value() : cancel.b.value); }
      else if (e.key === 'Enter' && def && !e.altKey && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLSelectElement)) {
        e.preventDefault(); e.stopPropagation(); def.btn.click();
      } else if (e.key === 'Tab') {
        const f = [...box.querySelectorAll('button, input, select, textarea, a[href]')].filter((x) => !x.disabled && x.offsetParent);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
      e.stopPropagation(); // keys in a dialog never reach the machine
    };
    const api = { close: finish, box };
    open.push(api);
    document.addEventListener('keydown', onKey, true);
    document.body.append(veil);
    if (onOpen) onOpen(api);
    const first = box.querySelector('input, select, textarea');
    (first || (def && def.btn) || box.querySelector('button'))?.focus();
  });
}

export const alertBox = (title, message, extra = {}) => dialog({ title, body: typeof message === 'string' ? [el('p', {}, message)] : message, ...extra });

export const confirmBox = (title, message, okLabel = 'OK') => dialog({
  title, body: [el('p', {}, message)],
  buttons: [{ label: 'Cancel', value: false, cancel: true }, { label: okLabel, value: true, default: true }],
});

export function promptBox(title, label, value = '') {
  const input = el('input', { type: 'text', value, 'aria-label': label, spellcheck: 'false' });
  return dialog({
    title, width: 420,
    body: [el('p', {}, label), input],
    buttons: [{ label: 'Cancel', value: null, cancel: true }, { label: 'OK', value: () => input.value.trim() || null, default: true }],
    onOpen: () => setTimeout(() => input.select(), 0),
  });
}
