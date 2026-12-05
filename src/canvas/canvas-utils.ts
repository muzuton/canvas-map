import type { App, View, WorkspaceLeaf } from 'obsidian';
import type { AllCanvasNodeData } from 'obsidian/canvas';
import type { Canvas, CanvasNode, CanvasView, Position } from './types';
import { randomId } from '../utils/id';

export const CANVAS_VIEW_TYPE = 'canvas';

export function isCanvasView(view: View | null | undefined): view is CanvasView {
	return (
		!!view &&
		view.getViewType() === CANVAS_VIEW_TYPE &&
		typeof (view as Partial<CanvasView>).canvas === 'object'
	);
}

export function getCanvasFromLeaf(leaf: WorkspaceLeaf): Canvas | null {
	return isCanvasView(leaf.view) ? leaf.view.canvas : null;
}

/** The canvas in the active leaf, if the active leaf is a canvas. */
export function getActiveCanvas(app: App): Canvas | null {
	const leaf = app.workspace.getMostRecentLeaf();
	return leaf ? getCanvasFromLeaf(leaf) : null;
}

/** Every canvas currently open in the workspace. */
export function getOpenCanvases(app: App): Canvas[] {
	return app.workspace
		.getLeavesOfType(CANVAS_VIEW_TYPE)
		.map(getCanvasFromLeaf)
		.filter((c): c is Canvas => c !== null);
}

/** Centre of the visible part of the canvas, in canvas coordinates. */
export function getViewportCenter(canvas: Canvas): Position {
	if (typeof canvas.posCenter === 'function') return canvas.posCenter();
	return { x: canvas.x, y: canvas.y };
}

/** Node data including any extra (non-core) keys stored in the JSON. */
export function getNodeData(node: CanvasNode): AllCanvasNodeData {
	return { ...(node.unknownData ?? {}), ...node.getData() };
}

/**
 * Adds a node to a live canvas, keeping any extra keys (such as `mapsidian`)
 * so they are saved to the `.canvas` file. Records one undo step and saves.
 *
 * `data.id` may be left empty; a new id is generated.
 */
export function addNodeToCanvas(
	canvas: Canvas,
	data: Omit<AllCanvasNodeData, 'id'> & { id?: string },
): CanvasNode | null {
	const full = { ...data, id: data.id || randomId() } as AllCanvasNodeData;

	if (typeof canvas.createTextNode === 'function') {
		const node = canvas.createTextNode({
			pos: { x: full.x, y: full.y },
			size: { width: full.width, height: full.height },
			text: full.type === 'text' ? full.text : '',
			focus: false,
			save: false,
		});
		// Apply the full data (type, exact position, colour, extra keys).
		node.setData({ ...full, id: node.id });
		canvas.pushHistory?.(canvas.getData());
		canvas.requestSave();
		return node;
	}

	// Fallback for Obsidian versions without createTextNode.
	if (typeof canvas.importData === 'function') {
		canvas.importData({ nodes: [full], edges: [] }, false);
	} else {
		const current = canvas.getData();
		canvas.setData({ ...current, nodes: [...current.nodes, full] });
	}
	canvas.pushHistory?.(canvas.getData());
	canvas.requestSave();
	return canvas.nodes.get(full.id) ?? null;
}
