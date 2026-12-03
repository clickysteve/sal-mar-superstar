// Undo / Redo for edits. The engine host reports each edit with the command that undoes it
// (host.js); this keeps them. Performance gestures (notes, panic) and the machine's own
// changes (macro steering, shift registers) are never recorded, so Undo takes back what you
// did without pulling the autonomous music somewhere else. Edits of one control in quick
// succession (a drag) are merged into one step, as in emmm and CLATTER.
export class History {
  constructor({ limit = 200, mergeMs = 1200, now = () => Date.now() } = {}) {
    this.limit = limit; this.mergeMs = mergeMs; this.now = now;
    this.undoStack = []; this.redoStack = [];
  }
  push(rec) {
    const top = this.undoStack[this.undoStack.length - 1];
    const t = this.now();
    if (top && top.key === rec.key && t - top.t < this.mergeMs) { top.redo = rec.redo; top.t = t; }
    else {
      this.undoStack.push({ ...rec, t });
      if (this.undoStack.length > this.limit) this.undoStack.shift();
    }
    this.redoStack = [];
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  get undoLabel() { return this.canUndo ? this.undoStack[this.undoStack.length - 1].label : ''; }
  get redoLabel() { return this.canRedo ? this.redoStack[this.redoStack.length - 1].label : ''; }
  // Returns the command to send, or null.
  undo() { const r = this.undoStack.pop(); if (!r) return null; this.redoStack.push(r); return r.undo; }
  redo() { const r = this.redoStack.pop(); if (!r) return null; this.undoStack.push({ ...r, t: 0 }); return r.redo; }
  clear() { this.undoStack = []; this.redoStack = []; }
}
