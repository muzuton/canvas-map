# Improvements

What changed in MapSidian, newest date first. One bullet per step, in the order
the work was done. Add a dated section for each session; keep bullets short but
complete enough to understand the change without reading the code.

## 2026-12-09

- Made zooming out and back in on a big map much lighter: Canvas only keeps the nodes in view on the page, so zooming adds and removes hundreds of node elements; each added element used to throw away the whole drawing cache and redraw every node of the map once per frame. Now only the elements Canvas just added are drawn, and elements leaving the view cause no work at all.
- Replaced the per-wall "keep behind the dots" check (one scan of all nodes for each wall, so walls × nodes per pass) with one scan per pass that moves all misplaced walls at once; the plugin's own reordering no longer schedules another redraw.
- Added a zoomed-out view: when Canvas itself switches to its zoomed-out mode (its own `mod-zoomed-out` class on the canvas wrapper, set at zoom -1.7, about 31 %), the map hides dot labels, hover buttons, the note symbol in linked dots (they stay larger than plain dots), the outline ring around dots and the invisible wide click copy of walls, so there is less to draw and the map reads more cleanly from far away. Pure CSS, no script runs while zooming. (A first version with its own 50 % check listened to the wrong save call: Canvas saves the viewport through the workspace layout, not the canvas file save, so the class never came off again.)

## 2026-12-07

- Renamed the plugin to **Canvas Map** (id `canvas-map`, version 0.1.26), because Obsidian's community directory rejects names containing "-sidian"; the `mapsidian` key in `.canvas` files and the CSS class names are unchanged, so existing canvases keep working, but the plugin folder must be renamed to `canvas-map` and the plugin re-enabled.

- Made zooming and panning a big canvas cheap again: a save of the viewport (Canvas saves on every zoom step) now only redraws once the gesture settles instead of once per step, and nodes whose data did not change since their last draw are skipped, so a 400 KB map no longer stalls while the map is zoomed.

- Shortened the label under a linked dot to the first 10 characters of the note's name plus `…`, so the labels of dots standing a grid step apart no longer run into each other; the dot's tooltip still shows the full name.

- Split walls into small parts: a wall drawn with the grid border tool is now a chain of one-grid-step pieces instead of straight runs, so every piece can be selected, moved, coloured or deleted on its own.
- Added two wall selection modes, switchable with a button in the canvas's bottom bar: **Single parts** selects only the piece under the pointer (the default, unchanged behaviour), while **Whole walls** also selects every touching piece of that wall and the dots sitting on those pieces, so moving or deleting takes the whole wall. The mode is kept in the settings across reloads.
- Stopped the drawing tools from selecting what is under the pointer: a press is taken before Canvas sees it, so a wall can be started on an existing wall or dot (for example to continue a wall from its end) instead of selecting that wall.
- Kept dots above walls with a fixed layer order, so a dot may sit on a wall but never under one, whichever was drawn first.
- Made overlapping walls impossible: when a new or dragged wall covers part of an existing one on the same grid line, the shorter of the two is deleted and the longer one stays.
- Made dots share no spot: a dot placed on a grid point another dot already uses — by the points tool, a dropped folder or a drag — moves to the nearest free point beside it instead.

- Added placing a whole folder at once: dropping a folder from the file explorer on a dot or on empty canvas places one linked dot per file in it, in natural name order (1, 2, 10), in a row on the grid, and the dot it is dropped on takes the first file — so ten files kept in a folder no longer have to be linked one by one.
- Added snapping for dragged selections: dragging a group (even a mixed one with freehand borders, cards or images) now moves each dot to the nearest grid point and each grid wall to the nearest grid line, while everything else keeps the position it was dropped at; a single wall snaps the same way, and Canvas's alignment guides are off during the drag so they cannot pull the group off the grid.

## 2026-12-06

- Gave points a larger invisible click area, and made the click test and the selection test use the same reach, so a dot that looks selected is not dropped again.
- Standardised the point grid on 40 px (grid walls fall back to 40 px when points are placed freely); new points snap by their centre, and a dragged point snaps to the grid when it is dropped.
- Added the **Draw grid border** tool: dragging on the grid traces a wall like the snake in Snake, turning 90° at a time, and dragging back over a run shortens it. Every straight run becomes its own thin border node, and all runs from one drag are a single undo step.
- Kept dots centred in their saved box, gave them a fixed size, and hid the resize handles and connection points on dots and borders so they cannot be resized and no arrow can be attached.
- Added the grid hover hint while placing points or drawing grid borders: the nearest grid point is white and the surrounding rings are grey, drawn behind the nodes.
- Showed the same grid hint while a dot is dragged with a grid on, so the snap target is visible before dropping.
- Fixed the grid border toolbar icon to `grid-3x-3` (Obsidian keeps the hyphens in Lucide's numbers).
- Made the grid tools and the point tool block selection: they do not select what is already there, clear the selection when activated, and switch themselves off if something still gets selected.
- Reworked freehand borders: no arrow connectors, no resize, a wider invisible hit area around the line, and only the line itself is selectable — the area inside a border stays free for the contents.
- Ignored stroke nodes that the drawing gesture did not actually touch, so drawing next to an existing border no longer grabs it.
- Made dots and borders follow the Canvas colour picker (presets 1–6, custom hex, theme accent as fallback) instead of the old `--canvas-color` variable.
- Added the tooltip with the linked note's name on a linked dot.
- Added confirmation dialogs before unlinking a dot and before deleting a linked dot, used by Delete/Backspace, the selection toolbar's trash button and the node menu's **Delete**; deletion is performed directly with one history entry rather than by replaying key presses.
- Showed the linked note's name underneath a linked dot, like a label on a map, keeping the label out of the way of clicks and moving the hover buttons below it.
- Changed opening a linked note to a two-step click: the first click selects the dot, the second opens the note in the canvas's own tab; Ctrl/Cmd-click opens it in a new tab. Removed the now-redundant "Open linked notes in" setting.
- Added a straight-line lock while drawing a grid border: holding Ctrl/Cmd keeps the wall on the axis it is already running, with no 90° turns, and releasing it leaves the drawn line and allows turning again.
- Added dropping a note from the file explorer onto a dot: the dot lights up while the note hovers it, and dropping links the dot instead of adding a file card. The drag is read from Obsidian's drag manager with the `obsidian://open?…&file=…` payload as fallback, the drop is taken through the canvas view's `handleDrop`, a card Canvas still adds is removed again, and the dot hit test uses on-screen rectangles so it works under the drag ghost and drop overlay.
