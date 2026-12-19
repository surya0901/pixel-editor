import {
  TRANSPARENT,
  History,
  colorToHex,
  createGrid,
  floodFill,
  getCell,
  hexToColor,
  line,
  resize,
  setCell,
} from './grid.js';

const PALETTE = [
  '#222120', '#5d5a55', '#a39e94', '#ffffff', '#7a2e1d', '#c0392b', '#e8590c', '#f2a53a',
  '#f7d96b', '#a8c256', '#4f8a3c', '#2c5d4f', '#3d7ea6', '#253b6e', '#6b4a8f', '#d98cb3',
];
const SIZES = [16, 32, 64];
const SAVE_KEY = 'pixel-editor:v1';
const BOARD_PX = 768; // backing store size. 768 divides evenly by 16, 32 and 64.

const board = document.getElementById('board');
const ctx = board.getContext('2d');
const preview = document.getElementById('preview');
const previewCtx = preview.getContext('2d');
board.width = board.height = BOARD_PX;

const state = {
  size: 32,
  grid: createGrid(32),
  tool: 'pencil',
  color: hexToColor('#e8590c'),
  gridlines: true,
  history: new History(),
  stroke: null, // { before, last: [x, y], start: [x, y], changed } while the pointer is down
  hover: null,
};

// ---------- persistence ----------

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ size: state.size, cells: Array.from(state.grid) }));
  } catch {
    // Private browsing or a full quota. Drawing still works, it just will not survive a reload.
  }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (saved && SIZES.includes(saved.size) && saved.cells?.length === saved.size ** 2) {
      state.size = saved.size;
      state.grid = Uint32Array.from(saved.cells);
    }
  } catch {
    // Corrupt or unreadable save: start blank.
  }
}

// ---------- rendering ----------

function css(color) {
  return color === TRANSPARENT ? null : colorToHex(color);
}

function render() {
  const { size, grid } = state;
  const cell = BOARD_PX / size;

  // Checkerboard under everything, so transparent cells read as transparent.
  const half = cell / 2;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);
  ctx.fillStyle = '#ebe9e4';
  for (let y = 0; y < size * 2; y++) {
    for (let x = y % 2; x < size * 2; x += 2) ctx.fillRect(x * half, y * half, half, half);
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fill = css(grid[y * size + x]);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
  }

  // Line tool: show where the line will land before the pointer is released.
  if (state.stroke && state.tool === 'line' && state.hover) {
    ctx.fillStyle = css(state.color);
    for (const [x, y] of line(...state.stroke.start, ...state.hover)) ctx.fillRect(x * cell, y * cell, cell, cell);
  }

  if (state.gridlines && size <= 32) {
    ctx.strokeStyle = 'rgb(0 0 0 / 0.1)';
    // The backing store is 768px but may be shown smaller. Scale the stroke so
    // lines stay about one screen pixel wide instead of aliasing away.
    ctx.lineWidth = Math.max(1, BOARD_PX / (board.clientWidth || BOARD_PX));
    ctx.beginPath();
    for (let i = 1; i < size; i++) {
      ctx.moveTo(i * cell + 0.5, 0);
      ctx.lineTo(i * cell + 0.5, BOARD_PX);
      ctx.moveTo(0, i * cell + 0.5);
      ctx.lineTo(BOARD_PX, i * cell + 0.5);
    }
    ctx.stroke();
  }

  if (state.hover && !state.stroke) {
    const [x, y] = state.hover;
    ctx.strokeStyle = '#222120';
    ctx.lineWidth = 2;
    ctx.strokeRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
  }

  renderPreview();
  document.getElementById('undo').disabled = !state.history.canUndo;
  document.getElementById('redo').disabled = !state.history.canRedo;
}

// Draws the grid at one canvas pixel per cell. Reused for export.
function paintActualSize(target, targetCtx) {
  const { size, grid } = state;
  target.width = target.height = size;
  const image = targetCtx.createImageData(size, size);
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i];
    image.data[i * 4] = c >>> 24;
    image.data[i * 4 + 1] = (c >>> 16) & 0xff;
    image.data[i * 4 + 2] = (c >>> 8) & 0xff;
    image.data[i * 4 + 3] = c & 0xff;
  }
  targetCtx.putImageData(image, 0, 0);
}

function renderPreview() {
  paintActualSize(preview, previewCtx);
}

// ---------- drawing ----------

function cellAt(event) {
  const box = board.getBoundingClientRect();
  const x = Math.floor(((event.clientX - box.left) / box.width) * state.size);
  const y = Math.floor(((event.clientY - box.top) / box.height) * state.size);
  const clamp = (n) => Math.min(state.size - 1, Math.max(0, n));
  return [clamp(x), clamp(y)];
}

function paint(cells, color) {
  let changed = false;
  for (const [x, y] of cells) changed = setCell(state.grid, state.size, x, y, color) || changed;
  return changed;
}

board.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  const at = cellAt(event);
  const [x, y] = at;

  if (state.tool === 'picker') {
    const picked = getCell(state.grid, state.size, x, y);
    if (picked !== TRANSPARENT) setColor(picked);
    setTool('pencil');
    return;
  }

  // Keep receiving move and up events even if the pointer leaves the canvas.
  board.setPointerCapture(event.pointerId);
  state.stroke = { before: state.grid.slice(), start: at, last: at, changed: false };

  if (state.tool === 'fill') {
    state.stroke.changed = floodFill(state.grid, state.size, x, y, state.color) > 0;
  } else if (state.tool !== 'line') {
    state.stroke.changed = paint([at], inkFor(state.tool));
  }
  state.hover = at;
  render();
});

board.addEventListener('pointermove', (event) => {
  const at = cellAt(event);
  const moved = !state.hover || at[0] !== state.hover[0] || at[1] !== state.hover[1];
  if (!moved) return;
  state.hover = at;

  const stroke = state.stroke;
  if (stroke && (state.tool === 'pencil' || state.tool === 'eraser')) {
    // Join this position to the previous one so fast drags leave no gaps.
    stroke.changed = paint(line(...stroke.last, ...at), inkFor(state.tool)) || stroke.changed;
    stroke.last = at;
  }
  render();
});

function endStroke() {
  const stroke = state.stroke;
  if (!stroke) return;

  if (state.tool === 'line' && state.hover) {
    stroke.changed = paint(line(...stroke.start, ...state.hover), state.color);
  }
  // One history entry per stroke, and none if the stroke changed nothing.
  if (stroke.changed) {
    state.history.record(stroke.before);
    save();
  }
  state.stroke = null;
  render();
}

board.addEventListener('pointerup', endStroke);
board.addEventListener('pointercancel', endStroke);
board.addEventListener('pointerleave', () => {
  if (state.stroke) return;
  state.hover = null;
  render();
});

const inkFor = (tool) => (tool === 'eraser' ? TRANSPARENT : state.color);

// ---------- undo / redo ----------

function step(direction) {
  const restored = state.history[direction](state.grid);
  if (!restored) return;
  // A snapshot from before a resize has a different length, so read the size from it.
  state.grid = restored;
  state.size = Math.sqrt(restored.length);
  syncSizes();
  save();
  render();
}

document.getElementById('undo').addEventListener('click', () => step('undo'));
document.getElementById('redo').addEventListener('click', () => step('redo'));

// ---------- tools, colours, sizes ----------

function setTool(tool) {
  state.tool = tool;
  document.querySelectorAll('[data-tool]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
  });
}

document.querySelectorAll('[data-tool]').forEach((button) => {
  button.addEventListener('click', () => setTool(button.dataset.tool));
});

function setColor(color) {
  state.color = color;
  const hex = colorToHex(color);
  document.getElementById('custom').value = hex;
  document.getElementById('hex').textContent = hex;
  document.querySelectorAll('#palette button').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.hex === hex));
  });
}

const paletteBox = document.getElementById('palette');
for (const hex of PALETTE) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.hex = hex;
  button.title = hex;
  button.setAttribute('aria-label', hex);
  button.style.setProperty('--c', hex);
  button.addEventListener('click', () => {
    setColor(hexToColor(hex));
    if (state.tool === 'eraser' || state.tool === 'picker') setTool('pencil');
  });
  paletteBox.append(button);
}

document.getElementById('custom').addEventListener('input', (event) => setColor(hexToColor(event.target.value)));

const sizeBox = document.getElementById('sizes');
for (const size of SIZES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('role', 'radio');
  button.dataset.size = size;
  button.textContent = size;
  button.addEventListener('click', () => {
    if (size === state.size) return;
    state.history.record(state.grid);
    state.grid = resize(state.grid, state.size, size);
    state.size = size;
    syncSizes();
    save();
    render();
  });
  sizeBox.append(button);
}

function syncSizes() {
  sizeBox.querySelectorAll('button').forEach((button) => {
    button.setAttribute('aria-checked', String(Number(button.dataset.size) === state.size));
  });
}

document.getElementById('gridlines').addEventListener('change', (event) => {
  state.gridlines = event.target.checked;
  render();
});

document.getElementById('clear').addEventListener('click', () => {
  if (state.grid.every((c) => c === TRANSPARENT)) return;
  state.history.record(state.grid);
  state.grid = createGrid(state.size);
  save();
  render();
});

// ---------- export ----------

document.querySelectorAll('[data-scale]').forEach((button) => {
  button.addEventListener('click', () => {
    const scale = Number(button.dataset.scale);
    const small = document.createElement('canvas');
    paintActualSize(small, small.getContext('2d'));

    const out = document.createElement('canvas');
    out.width = out.height = state.size * scale;
    const outCtx = out.getContext('2d');
    outCtx.imageSmoothingEnabled = false; // keep hard pixel edges when scaling up
    outCtx.drawImage(small, 0, 0, out.width, out.height);

    out.toBlob((blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `pixel-art-${state.size}x${state.size}@${scale}x.png`;
      link.click();
      URL.revokeObjectURL(link.href);
    });
  });
});

// ---------- keyboard ----------

const KEYS = { b: 'pencil', e: 'eraser', l: 'line', g: 'fill', i: 'picker' };

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && key === 'z') {
    event.preventDefault();
    step(event.shiftKey ? 'redo' : 'undo');
  } else if ((event.ctrlKey || event.metaKey) && key === 'y') {
    event.preventDefault();
    step('redo');
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey && KEYS[key]) {
    setTool(KEYS[key]);
  }
});

// ---------- start ----------

load();
setTool('pencil');
setColor(state.color);
syncSizes();
render();
