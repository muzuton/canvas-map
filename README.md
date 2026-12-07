# Canvas Map

Canvas Map is an Obsidian plugin that extends the core **Canvas** with map-making tools: **points** that can link to your notes, and **borders** for drawing regions — freehand, or walls snapped to the point grid. Planned features include maps of the `.md` notes in your vault.

## Features

### Tools and Escape

Tools like **Place points** live in the canvas toolbar at the bottom. Select a tool's button (or run its **Toggle tool** command) to switch it on. **Escape always switches the active tool off**, and only one tool is active at a time.

While **Place points**, **Draw border** or **Draw grid border** is on, clicks on cards, borders and arrows do not select them, so nothing is picked up by mistake. The **Draw grid border** tool goes further: a press on an existing wall or dot starts a new wall from that grid point, so a wall can be continued from the end of another one. Switching one of these tools on also clears the current selection, and if something still gets selected (for example with a keyboard shortcut), the tool switches itself off, so a drawing mode and a selection are never on together.

### Grid hover hint

While **Place points** or **Draw grid border** is on, hovering the canvas shows the grid around the pointer: the nearest grid point — where a click would land — as a **white dot**, and the points around it as grey dots that fade out ring by ring. It is only a hint; nothing is added until you click or drag. The same grid appears while you drag a point, so you can see the grid point it will snap to. With the point grid off, points show no hint (grid borders still show their 40 px grid).

### Points

Small round markers you can place anywhere on a canvas.

- **Place points** tool (dot icon in the toolbar): click empty canvas space to drop points. Press **Escape** to stop. New points snap to a 40 × 40 px grid by default, so they line up; the dot's **centre** sits on the grid point, so dots sit exactly where grid border walls meet. Two dots never share a spot: a dot dropped on a taken grid point, or dragged onto one, moves to the nearest free point beside it. **Settings → Canvas Map → Point grid** switches it to 20 px or off.
- **Add point at center of view** command.
- A point has an invisible click area around its dot, so you can click slightly next to one; its size is the **Click area** setting.
- Drag a point while a grid is on and it snaps to the grid when you drop it. Points snap by their centre, so a dot placed by an older build is re-centred on the grid the first time you drag it. Obsidian's alignment guides are off during that drag, so they cannot pull the point off the grid.
- **Drag a selection** — dots, walls and anything else together — and only the dots and grid walls are rearranged: each dot goes to its nearest grid point and each wall to the nearest grid line, alone or in the group, while freehand borders, cards and images keep the position they were dropped at. With the point grid off, dots stay free but walls still snap to their 40 px grid.
- Points keep their size and shape (no resizing). When you zoom out, they shrink more slowly than the map, so they stay visible, like markers on a map.
- Color them with the core color picker, like any card. Points have a fixed size; the default color is under **Settings → Canvas Map**.

### Linking a point to a note

- **Double-click** a point, or right-click it and choose **Link to note…**, then pick a note. The dot turns into a small note symbol, and the note's name is shown underneath it, shortened to its first characters plus `…` so labels of neighbouring dots do not run into each other; hover the symbol for the full name.
- **Drag a note from the file explorer onto a dot** to link it: the dot lights up while the note hovers it, and dropping links the dot instead of adding a card to the canvas.
- **Drag a folder onto a dot, or anywhere on the canvas**, to place one linked dot per file in it, in name order, in a row: a folder of ten files becomes ten dots in one go. The dot you drop the folder on takes the first file. Only the folder's own files are used (subfolders are not searched), and every file counts, not just notes.
- **Click the symbol once to select the point, then click it again to open the note** in the tab the canvas is in; **Ctrl-click (Cmd-click on macOS)** on the selected symbol opens it in a new tab instead. Dragging still moves the point.
- Points have no resize handles and no connection points, so an arrow cannot be attached by accident.
- Right-click → **Change linked note…** or **Turn back into dot**. The same actions are available as commands for the selected point.
- Unlinking a dot asks for confirmation first, and so does deleting a dot that is linked to a note — whether you press **Delete**, use the **Remove** button in the selection toolbar, or pick **Delete** from the right-click menu. The note itself is never deleted.
- Hover the symbol to see which note it opens. If you rename the note, the link follows it.

### Drawing freehand borders

- **Draw border** tool (pencil icon in the toolbar): drag on empty canvas space to draw a freehand line, like the outline of a region on a map. Release to finish; **Escape** switches the tool off (and cancels a border you are still drawing).
- A border is not a canvas edge: it does not connect nodes and never turns into an arrow.
- Select a border to move or delete it like a card, and color it with the core color picker. Default thickness and color are under **Settings → Canvas Map**.
- Only the line itself is clickable — with a wide invisible margin around it, so a thin line is easy to hit — and only the line selects it. The area inside a large border stays usable, and selecting something inside a border does not select the border with it.
- Borders have no resize handles and no connection points, so they keep their thickness and no arrow can be attached to them.

### Drawing grid borders

- **Draw grid border** tool (grid icon in the toolbar): walls that follow the point grid (40 px by default, like points). Drag and the wall trails behind the pointer on the grid, turning 90° at a time like the snake in Snake; drag back over a run to shorten it. Release to finish.
- Hold **Ctrl** (Cmd on macOS) while dragging — before or during the drag — to keep the wall on one straight line: it only extends along the direction it is already going, and 90° turns wait until you let go. What was drawn stays when you release, and turning works again.
- Every grid step becomes its own wall part, so a wall is always a chain of small parts from one grid point to the next, never one long line. Each part has a thin box you can grab, and the parts are separate: move, color or delete them one by one.
- **Wall selection** button in the canvas's bottom bar switches how a press on a wall picks it up. **Single parts** (default): only the part under the pointer is selected, and moving or deleting acts on those parts alone. **Whole walls**: every touching part of that wall is selected too, along with the dots sitting on it, so moving or deleting takes the whole wall. Touching is read from the shared grid points, so it also works after parts were moved or the canvas was reloaded.
- A wall's centreline runs through the grid points, so a wall's corner and a dot's centre are the same place.
- Grid borders are always kept behind the dots, whichever was drawn first, so a dot can sit on a wall and stays readable and clickable there.
- No two walls lie on top of each other: when a wall is drawn or dragged onto another one on the same grid line, the shorter of the two is deleted and the longer one stays.
- Like dots, walls have no resize handles and no connection points, so they keep their thickness and no arrow can be attached to them.
- New walls are 10 px thick by default; change that with **Settings → Canvas Map → Grid border thickness**. They use the border color.
- All runs from one drag are a single undo step.

## File format

Canvas Map keeps `.canvas` files valid [JSON Canvas](https://jsoncanvas.org). Its nodes are normal nodes with one extra `mapsidian` key, which core Canvas ignores but keeps when it saves. A point looks like this:

```json
{"id":"9f2c4e1a7b3d5f60","type":"text","text":"","x":-48,"y":-48,"width":16,"height":16,"color":"4","mapsidian":{"type":"point","v":1,"size":16}}
```

The node box is exactly the dot (`size`) and the dot's **centre** is snapped to the point grid (40 by default), so its `x`/`y` are half a dot up and left of a grid point: a dot centred on (0, 0) is saved at -8, -8. The invisible click area around the dot and the hover buttons are CSS only, so the saved box stays small. A linked point shows a note symbol twice the dot's size.

A linked point stores the link as a wikilink in its text, e.g. `"text":"[[Projects/Plan]]"`, plus the note's path so the link can follow a rename:

```json
"mapsidian":{"type":"point","v":1,"size":16,"file":"Projects/Plan.md"}
```

A drawn border keeps its points relative to the node's top-left corner, so moving the node moves the line:

```json
{"id":"…","type":"text","text":"","x":-320,"y":-180,"width":640,"height":420,
 "mapsidian":{"type":"stroke","v":1,"points":[[0,0],[40,12],[90,8]],"width":3,"w":640,"h":420}}
```

A wall from the grid border tool has the same shape plus `"grid":true`, and each straight run is its own node, e.g. a horizontal run of 200 px is a node about 214 × 14 px with two points.

Without the plugin the file still opens in core Canvas; a point just shows as a small card (with a clickable link if it is linked).

## Development

- Node.js 18 or later.
- `npm install`, then `npm run dev` to rebuild `main.js` on every change.
- `npm run build` for a production build, `npm run lint` to lint.
- To try it, copy or symlink `main.js`, `manifest.json` and `styles.css` into `<Vault>/.obsidian/plugins/canvas-map/`, reload Obsidian, and enable **Canvas Map** under **Settings → Community plugins**.
- While iterating, bump `version` in `manifest.json` (and `package.json`) for every build — 0.1.1, 0.1.2, … — so the version shown under **Settings → Community plugins** says which build is loaded. A release keeps its version for good: the GitHub release tag must be exactly the `manifest.json` version, with no leading `v`, and an already-published version can never be reused. Current build: `0.1.26`.

### Code layout

```
src/
  main.ts                  plugin lifecycle only
  settings.ts              settings and settings tab
  canvas/
    types.ts               typings for Obsidian's internal (undocumented) Canvas API
    canvas-utils.ts        helpers: find canvases, add nodes, read node data
    canvas-manager.ts      tracks open canvases and hands them to features
  tools/
    tool.ts                the CanvasTool interface (a mode like "place points")
    tool-manager.ts        toolbar buttons, toggle commands, Escape handling
  ui/                      modals and other shared UI
  features/
    feature.ts             the CanvasFeature interface
    index.ts               list of enabled features
    points/                the points feature (dots and note links)
    strokes/               the border features (freehand and grid walls)
    node-meta.ts           the shared `mapsidian` key in the JSON
  utils/
```

New modes (for example a highlighter or a text tool) should be a `CanvasTool` registered with `plugin.tools.register(...)`, so they get a toolbar button, a toggle command and Escape for free. Each feature implements `CanvasFeature` (`onload`, `attachCanvas`, `decorateNode`, `onunload`) and is registered in `src/features/index.ts`. All access to Obsidian's internal Canvas objects goes through `src/canvas/`, so an Obsidian update only needs fixing there.

## License

0-BSD
