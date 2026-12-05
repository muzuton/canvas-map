# MapSidian

MapSidian is an Obsidian plugin that extends the core **Canvas** with map-making tools. Planned features include maps of the `.md` notes in your vault and drawing lines. The first feature is **points**.

## Features

### Points

Small round markers you can place anywhere on a canvas.

- **Toolbar button**: select the dot icon in the canvas toolbar at the bottom to turn point placement on, then click empty canvas space to drop points. Press **Escape** or select the button again to stop.
- **Commands**: **MapSidian: Add point at center of view** and **MapSidian: Toggle point placement mode**.
- Points can be moved, selected, deleted and colored like any other canvas node (use the core color picker).
- **Settings → MapSidian**: default point size and color.

## File format

MapSidian keeps `.canvas` files valid [JSON Canvas](https://jsoncanvas.org). Its nodes are normal nodes with one extra `mapsidian` key, which core Canvas ignores but keeps when it saves. A point looks like this:

```json
{"id":"9f2c4e1a7b3d5f60","type":"text","text":"","x":-8,"y":-8,"width":16,"height":16,"color":"4","mapsidian":{"type":"point","v":1}}
```

Without the plugin the file still opens in core Canvas; a point just shows as a small empty card.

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
  features/
    feature.ts             the CanvasFeature interface
    index.ts               list of enabled features
    points/                the points feature
  utils/
```

Each feature implements `CanvasFeature` (`onload`, `attachCanvas`, `decorateNode`, `onunload`) and is registered in `src/features/index.ts`. All access to Obsidian's internal Canvas objects goes through `src/canvas/`, so an Obsidian update only needs fixing there.

## License

0-BSD
