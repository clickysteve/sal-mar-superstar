// Files: patch documents and WAV export. File names follow Slop Factory Core's naming
// (`fileName`, `slug` from @slopfactory/core/export), as in the other applications.
import { fileName, slug } from '@slopfactory/core/export';

export const PATCH_FORMAT = 'salmar-patch';
export const PATCH_EXT = 'salmar.json';

export const patchFileName = (name) => fileName([slug(name || 'patch')], PATCH_EXT);
export const wavFileName = (name, seconds) => fileName(['sal-mar-superstar', slug(name || 'patch'), `${seconds}s`], 'wav');

/** Read a patch file's text; throws an Error with a message fit for the user. */
export function parsePatch(text) {
  let p;
  try { p = JSON.parse(text); } catch { throw new Error('This file is not a patch: it is not JSON.'); }
  if (!p || p.format !== PATCH_FORMAT) throw new Error('This file is not a Sal-Mar Superstar patch (.salmar.json).');
  return p;
}

export function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function chooseFile(accept) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept; inp.hidden = true;
    inp.addEventListener('change', () => { resolve(inp.files[0] || null); inp.remove(); });
    inp.addEventListener('cancel', () => { resolve(null); inp.remove(); });
    document.body.append(inp);
    inp.click();
  });
}
