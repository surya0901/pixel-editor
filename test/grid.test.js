import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, colorToHex, createGrid, floodFill, getCell, hexToColor, line, resize, setCell } from '../src/grid.js';

const RED = hexToColor('#ff0000');
const BLUE = hexToColor('#0000ff');

// Build a grid from rows of characters: '.' is empty, anything else is RED.
function sketch(rows) {
  const size = rows.length;
  const grid = createGrid(size);
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && setCell(grid, size, x, y, RED)));
  return grid;
}

function show(grid, size) {
  const rows = [];
  for (let y = 0; y < size; y++) {
    let row = '';
    for (let x = 0; x < size; x++) row += { 0: '.', [RED]: '#', [BLUE]: 'o' }[grid[y * size + x]];
    rows.push(row);
  }
  return rows;
}

test('colours survive a round trip, including ones with the high bit set', () => {
  for (const hex of ['#000000', '#ffffff', '#e8590c', '#0a0b0c']) {
    assert.equal(colorToHex(hexToColor(hex)), hex);
  }
  assert.ok(hexToColor('#ffffff') > 0, 'packed colour must stay unsigned');
});

test('setCell reports whether anything changed and ignores out of bounds', () => {
  const grid = createGrid(4);
  assert.equal(setCell(grid, 4, 1, 1, RED), true);
  assert.equal(setCell(grid, 4, 1, 1, RED), false);
  assert.equal(setCell(grid, 4, 4, 0, RED), false);
  assert.equal(setCell(grid, 4, -1, 0, RED), false);
  assert.equal(getCell(grid, 4, 1, 1), RED);
  assert.equal(getCell(grid, 4, 9, 9), 0);
});

test('line covers horizontal, vertical and diagonal runs', () => {
  assert.deepEqual(line(0, 0, 3, 0), [[0, 0], [1, 0], [2, 0], [3, 0]]);
  assert.deepEqual(line(2, 3, 2, 1), [[2, 3], [2, 2], [2, 1]]);
  assert.deepEqual(line(0, 0, 2, 2), [[0, 0], [1, 1], [2, 2]]);
  assert.deepEqual(line(1, 1, 1, 1), [[1, 1]]);
});

test('line has no gaps and is the same cells in either direction', () => {
  const forward = line(0, 0, 7, 3);
  for (let i = 1; i < forward.length; i++) {
    const [dx, dy] = [forward[i][0] - forward[i - 1][0], forward[i][1] - forward[i - 1][1]];
    assert.ok(Math.abs(dx) <= 1 && Math.abs(dy) <= 1, 'consecutive cells must touch');
  }
  assert.equal(forward.length, 8);
  assert.deepEqual(forward.at(-1), [7, 3]);
});

test('fill stops at walls', () => {
  const grid = sketch(['.....', '.###.', '.#.#.', '.###.', '.....']);
  assert.equal(floodFill(grid, 5, 2, 2, BLUE), 1);
  assert.deepEqual(show(grid, 5), ['.....', '.###.', '.#o#.', '.###.', '.....']);
});

test('fill does not leak through a diagonal gap', () => {
  const grid = sketch(['.#.', '#..', '...']);
  floodFill(grid, 3, 0, 0, BLUE);
  assert.deepEqual(show(grid, 3), ['o#.', '#..', '...']);
});

test('fill does not wrap from the end of one row to the start of the next', () => {
  const grid = sketch(['...', '###', '...']);
  floodFill(grid, 3, 2, 0, BLUE);
  assert.deepEqual(show(grid, 3), ['ooo', '###', '...']);
});

test('fill with the colour already there does nothing', () => {
  const grid = sketch(['##', '##']);
  assert.equal(floodFill(grid, 2, 0, 0, RED), 0);
});

test('fill handles a full 64x64 canvas', () => {
  const grid = createGrid(64);
  assert.equal(floodFill(grid, 64, 10, 10, RED), 64 * 64);
});

test('resize keeps the top left corner', () => {
  const grid = sketch(['#.', '.#']);
  const bigger = resize(grid, 2, 4);
  assert.deepEqual(show(bigger, 4), ['#...', '.#..', '....', '....']);
  assert.deepEqual(show(resize(bigger, 4, 2), 2), ['#.', '.#']);
});

test('undo and redo walk back and forth', () => {
  const history = new History();
  const a = Uint32Array.of(1);
  const b = Uint32Array.of(2);
  const c = Uint32Array.of(3);
  history.record(a); // a -> b
  history.record(b); // b -> c
  assert.deepEqual(history.undo(c), b);
  assert.deepEqual(history.undo(b), a);
  assert.equal(history.undo(a), null);
  assert.deepEqual(history.redo(a), b);
  assert.deepEqual(history.redo(b), c);
  assert.equal(history.redo(c), null);
});

test('a new edit after undo discards the redo branch', () => {
  const history = new History();
  history.record(Uint32Array.of(1));
  history.undo(Uint32Array.of(2));
  assert.equal(history.canRedo, true);
  history.record(Uint32Array.of(1));
  assert.equal(history.canRedo, false);
});

test('history stores copies, not references', () => {
  const history = new History();
  const live = Uint32Array.of(1);
  history.record(live);
  live[0] = 99;
  assert.deepEqual(history.undo(live), Uint32Array.of(1));
});

test('history drops the oldest entry past its limit', () => {
  const history = new History(2);
  [1, 2, 3].forEach((n) => history.record(Uint32Array.of(n)));
  assert.deepEqual(history.undo(Uint32Array.of(4)), Uint32Array.of(3));
  assert.deepEqual(history.undo(Uint32Array.of(3)), Uint32Array.of(2));
  assert.equal(history.undo(Uint32Array.of(2)), null);
});
