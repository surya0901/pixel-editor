# Notes

## Data model

The drawing is a `Uint32Array` with one entry per cell, row by row, so cell (x, y) is at index `y * size + x`. Each entry is a colour packed as `0xRRGGBBAA`. Zero means transparent.

Why not a grid of divs, or an array of hex strings?

- Copying a typed array is one `slice()`. That makes undo snapshots trivial.
- Comparing two cells is an integer comparison, which flood fill does thousands of times.
- Export is a loop that unpacks each integer into four bytes of an `ImageData`.

One catch with packing: JavaScript bitwise operators work on signed 32 bit integers, so `0xff000000 | x` comes out negative. `>>> 0` converts back to unsigned. Without it, colours with a red channel of 128 or more would not compare equal to the values stored in the array. There is a test for this.

## Joining up a drag: Bresenham's line

The browser does not send a pointer event for every pixel the mouse crosses. Drag quickly and consecutive events can be several cells apart, so painting only the cell under each event leaves a dotted trail.

The fix is to draw a line from the previous cell to the current one on every move. Bresenham's algorithm picks which cells that line passes through using only integer addition. It tracks an error term for how far the ideal line has drifted from the cell centre, and steps in x, y or both to keep that error small.

The same function powers the line tool, which previews the line while dragging and commits it on release.

## Flood fill

Start at the clicked cell, remember its colour (the target), and spread to every connected cell of the same colour.

Two decisions:

- An explicit stack instead of recursion. Recursion depth can reach the number of cells filled, and a loop has no ceiling to worry about.
- 4-connected, not 8-connected. Fill spreads up, down, left and right but not diagonally. If it went diagonally, a one pixel wide diagonal outline would not hold paint in.

The neighbour checks work on flat indices, so "left" is `i - 1`. That is only valid if the cell is not in column 0, otherwise `i - 1` is the last cell of the row above and the fill wraps around the edge. The code checks the column first, and a test covers it.

If the target colour equals the fill colour the function returns immediately. Without that check it would loop forever, because filled cells would still match the target.

## Undo and redo

Two stacks of full snapshots. Before each edit, the current grid is pushed to the undo stack. Undo pops it and pushes the present state to the redo stack. Redo does the reverse. Making a new edit clears the redo stack, because that future no longer follows from the present.

One stroke is one history entry. The snapshot is taken on pointer down and recorded on pointer up, and only if something actually changed. Otherwise a single drag would need dozens of undos, and clicking with the same colour would add empty steps.

Snapshots rather than diffs: a 64 by 64 grid is 16 KB, and the history is capped at 100 entries, so the worst case is 1.6 MB. Diffs (or the command pattern) would matter for a much larger canvas.

`record` copies the array it is given. If it stored the reference, later edits would change the "saved" state too. There is a test for that as well.

## Rendering

The visible canvas has a fixed 768px backing store, chosen because it divides evenly by 16, 32 and 64, so cells always land on whole pixels. CSS scales it to fit the window with `image-rendering: pixelated`.

The preview and the export share one function that writes the grid into an `ImageData` at one pixel per cell. Export then draws that tiny canvas onto a larger one with `imageSmoothingEnabled = false`, which is nearest neighbour scaling and keeps every pixel a sharp square.

## Input

Pointer events cover mouse, touch and pen with one set of handlers. Two details matter:

- `setPointerCapture` on pointer down, so a stroke that leaves the canvas still receives its pointer up. Without it the stroke never ends and nothing is recorded.
- `touch-action: none` on the canvas, so dragging on a phone draws instead of scrolling the page.

## Saving

The grid is written to `localStorage` after every stroke, wrapped in try/catch because storage can be unavailable (private browsing) or full. On load the saved data is validated (known size, right number of cells) before use.

## Not done

Layers, selection and move, zoom and pan for larger canvases, and a redraw that only repaints changed cells. At 64 by 64 a full repaint is 4,096 rectangles, which is fast enough that the simple approach wins.
