// Pixel data and the algorithms that edit it. No DOM in here.
//
// A canvas is a flat Uint32Array of size * size cells, row by row. Each cell
// is one colour packed as 0xRRGGBBAA, and 0 means transparent.

export const TRANSPARENT = 0;

export function createGrid(size) {
  return new Uint32Array(size * size);
}

export function hexToColor(hex) {
  return ((parseInt(hex.slice(1), 16) << 8) | 0xff) >>> 0;
}

export function colorToHex(color) {
  return `#${(color >>> 8).toString(16).padStart(6, '0')}`;
}

const inside = (size, x, y) => x >= 0 && y >= 0 && x < size && y < size;

// Returns true if the cell changed, so callers can skip redraws and history
// entries for strokes that did nothing.
export function setCell(grid, size, x, y, color) {
  if (!inside(size, x, y)) return false;
  const i = y * size + x;
  if (grid[i] === color) return false;
  grid[i] = color;
  return true;
}

export function getCell(grid, size, x, y) {
  return inside(size, x, y) ? grid[y * size + x] : TRANSPARENT;
}

// Bresenham's line: every cell on the straight line between two cells, using
// only integer maths. Also used to join up pointer events, because a fast
// drag reports positions several cells apart and would leave gaps.
export function line(x0, y0, x1, y1) {
  const cells = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;

  for (;;) {
    cells.push([x0, y0]);
    if (x0 === x1 && y0 === y1) return cells;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

// Flood fill with an explicit stack. The recursive version is shorter, but its
// depth can reach the number of cells being filled. A loop with its own stack
// has no such ceiling and is easier to reason about.
// Fills 4-connected cells only, so colour does not leak through diagonal gaps.
export function floodFill(grid, size, x, y, color) {
  if (!inside(size, x, y)) return 0;
  const target = grid[y * size + x];
  if (target === color) return 0;

  let filled = 0;
  const stack = [y * size + x];
  while (stack.length) {
    const i = stack.pop();
    if (grid[i] !== target) continue;
    grid[i] = color;
    filled++;

    const cx = i % size;
    if (cx > 0) stack.push(i - 1);
    if (cx < size - 1) stack.push(i + 1);
    if (i >= size) stack.push(i - size);
    if (i < size * (size - 1)) stack.push(i + size);
  }
  return filled;
}

// Nearest neighbour resize, anchored top left. Used when the canvas size changes.
export function resize(grid, from, to) {
  const out = createGrid(to);
  const n = Math.min(from, to);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) out[y * to + x] = grid[y * from + x];
  }
  return out;
}

// Undo and redo as two stacks of full snapshots. A 64x64 grid is 16 KB, so a
// hundred of them is 1.6 MB. Storing diffs would be smaller and is not needed.
export class History {
  #undo = [];
  #redo = [];
  #limit;

  constructor(limit = 100) {
    this.#limit = limit;
  }

  // Call with the state as it was BEFORE an edit.
  record(snapshot) {
    this.#undo.push(snapshot.slice());
    if (this.#undo.length > this.#limit) this.#undo.shift();
    this.#redo.length = 0; // a new edit throws away the redo branch
  }

  undo(current) {
    if (!this.#undo.length) return null;
    this.#redo.push(current.slice());
    return this.#undo.pop();
  }

  redo(current) {
    if (!this.#redo.length) return null;
    this.#undo.push(current.slice());
    return this.#redo.pop();
  }

  get canUndo() {
    return this.#undo.length > 0;
  }

  get canRedo() {
    return this.#redo.length > 0;
  }
}
