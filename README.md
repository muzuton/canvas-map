# MapSidian

MapSidian is an Obsidian plugin that extends the core **Canvas** with map-making tools. Planned features include maps of the `.md` notes in your vault and drawing lines. The first feature is **points**.

## Features

### Tools and Escape

Tools like **Place points** live in the canvas toolbar at the bottom. Select a tool's button (or run its **Toggle tool** command) to switch it on. **Escape always switches the active tool off**, and only one tool is active at a time.

### Points

Small round markers you can place anywhere on a canvas.

- **Place points** tool (dot icon in the toolbar): click empty canvas space to drop points. Press **Escape** to stop.
- **Add point at center of view** command.
- Points keep their size and shape (no resizing). When you zoom out, they shrink more slowly than the map, so they stay visible, like markers on a map.
- Color them with the core color picker, like any card. The default color and size of new points are under **Settings → MapSidian**.

### Linking a point to a note

- **Double-click** a point, or right-click it and choose **Link to note…**, then pick a note. The dot turns into a small note symbol.
- **Click the symbol** to open the note (in a new tab by default, configurable in settings; Ctrl/Cmd-click opens it to the side). Dragging still moves the point.
- Right-click → **Change linked note…** or **Turn back into dot**. The same actions are available as commands for the selected point.

## File format

MapSidian keeps `.canvas` files valid [JSON Canvas](https://jsoncanvas.org). Its nodes are normal nodes with one extra `mapsidian` key, which core Canvas ignores but keeps when it saves. A point looks like this:

```json
{"id":"9f2c4e1a7b3d5f60","type":"text","text":"","x":-8,"y":-8,"width":16,"height":16,"color":"4","mapsidian":{"type":"point","v":1}}
```

A linked point stores the link as a wikilink in its text, e.g. `"text":"[[Projects/Plan]]"`.

Without the plugin the file still opens in core Canvas; a point just shows as a small card (with a clickable link if it is linked).

## Development

- Node.js 18 or later.
- `npm install`, then `npm run dev` to rebuild `main.js` on every change.
- `npm run build` for a production build, `npm run lint` to lint.
- To try it, copy or symlink `main.js`, `manifest.json` and `styles.css` into `<Vault>/.obsidian/plugins/mapsidian/`, reload Obsidian, and enable **MapSidian** under **Settings → Community plugins**.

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
    points/                the points feature
  utils/
```

New modes (for example drawing lines) should be a `CanvasTool` registered with `plugin.tools.register(...)`, so they get a toolbar button, a toggle command and Escape for free. Each feature implements `CanvasFeature` (`onload`, `attachCanvas`, `decorateNode`, `onunload`) and is registered in `src/features/index.ts`. All access to Obsidian's internal Canvas objects goes through `src/canvas/`, so an Obsidian update only needs fixing there.

## License

0-BSD
