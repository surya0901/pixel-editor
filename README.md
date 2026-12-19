# Pixel editor

**[Live demo](https://surya0901.github.io/pixel-editor/)**

A small pixel art editor that runs in the browser. Pencil, eraser, line, flood fill, colour picker, undo and redo, and PNG export with hard edges at 1×, 8× or 16×.

![The editor with a potted plant drawn on a 16 by 16 canvas](docs/editor.png)

No build step and no dependencies. The starting point was the [Codédex pixel art maker tutorial](https://www.codedex.io/projects/build-a-pixel-art-maker-with-html-css-and-javascript), which builds the grid out of one `<div>` per cell and colours them on click. This version keeps the pixels in a typed array and draws to a single canvas, which is what makes fill, lines, undo and export straightforward.

## Run it

```
npm start        # python3 -m http.server 8080
npm test
```

It uses ES modules, so it has to be served rather than opened as a file.

## Using it

| Key | Tool |
| --- | --- |
| B | Pencil |
| E | Eraser |
| L | Line (drag from start to end) |
| G | Fill |
| I | Pick a colour from the canvas |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |

Your drawing is saved in the browser as you go. Changing the canvas size keeps the top left of the drawing and can be undone.

## Layout

```
src/grid.js   pixel data, Bresenham line, flood fill, undo history
src/app.js    canvas rendering, pointer and keyboard input, export
test/         node:test, no dependencies
```

All the logic that can be wrong in an interesting way lives in `grid.js` and has no DOM in it, so it is tested directly in Node.

[NOTES.md](NOTES.md) explains the data model and the three algorithms.
