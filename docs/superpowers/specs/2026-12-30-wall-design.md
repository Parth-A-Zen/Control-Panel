# Achievements

A blank wall for the user's achievements, as posters they make themselves. It starts empty. In the code it is called the wall.

## What it does

- **Hang.** Pictures dropped on the page hang where they were dropped, each in a frame with a mat. Several at once hang side by side, in rows, and none covers another of them. "Add poster" opens the file picker and uses the first free place. Anything that is not a picture the app can show is refused, with the reason.
- **Move** by dragging, **resize** by a corner. The shape always stays, and so does the opposite corner. A finger rests on a poster for a moment first, so that it can still scroll. Escape puts it back. It is saved once, when it is let go.
- **Keyboard.** Arrows move, + and - resize, Delete deletes, Enter shows it large. The name of the file, without its ending, is the description.
- **Order.** The one last moved or resized is on top.
- **Delete**, in the "…" menu, takes the poster down. Undo brings it back.
- **Large.** Choosing a poster shows it over the page. Escape or a click closes it.
- **Missing.** A poster whose picture cannot be found stays where it is and says so.

One frame, without choices: gold by night and dark wood by day. The mat is paper in both, as most see-through pictures are made for that.

## Space

Everything is measured in widths of the wall, also up and down, and also the frame. So it is the same arrangement at 1440 and at 360 px. The longer side of a picture is 0.12 to 0.964 of the wall. Nothing goes off the sides or the top, and the wall grows downwards.

## Data

The page is a module of its own. It has nothing to do with Files: its pictures are not in that list, its folders or its trash, and nothing done there changes the wall.

- `wall?: { id, file, x, y, w, shape, z }[]`: the posters. `file` is the name of the picture.
- `wallGone?: { file, day }[]`: the pictures of deleted posters.

Both are absent until they are needed, so older data stays the same, byte for byte. Damage is repaired onto the wall where it can be, and otherwise only the wall is set aside.

## Pictures

`src/storage/ownFiles.ts` keeps them. It knows nothing of the wall, only a folder and which names are needed.

- **Names** are such as `Chess final 1f0c9a2b.png`: as the file was, with a code. So a picture is never taken for a file of the user's own, or for one from another browser. Nothing is ever replaced.
- **In the browser** they are in a database of their own. Each is stored there before its poster hangs.
- **In the folder** they are in "Achievements", which may already hold other files. `sync.ts` has them moved there after the data and Files are done. The one in the browser goes only once both were compared byte by byte. One that cannot be written stays in the browser, and the usual notice says why.
- **Another folder** gets a copy of all of them before it counts as chosen.
- **Deleted** ones go 7 to 60 days later, so an undo always finds its picture. Only names with the code can go, and never one that a poster uses. Outside those days the clock may be wrong, and the picture stays.

## Speed

The wall shows a picture of at most 1280 px on its longer side, made once for each file and kept in the browser. It is also what shows while the folder is not connected. Only pictures within half a screen of what is visible are loaded. While something is dragged, only its own style changes.

## Not in it

Captions, dates, a choice of frames, turning, snapping, more than one wall, sharing, a list of what was deleted.
