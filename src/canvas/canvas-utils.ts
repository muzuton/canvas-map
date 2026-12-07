import type { App, EventRef, Menu, View, WorkspaceLeaf } from 'obsidian';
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
 * Tags the hover/selection overlay while it is over a node matching
 * `isTarget`, so styles.css can hide the resize handles and edge connection
 * points there. Returns the cleanup for detaching the canvas.
 */
export function watchInteractionTarget(
	canvas: Canvas,
	isTarget: (data: AllCanvasNodeData) => boolean,
	className: string,
): () => void {
	const layer = canvas.nodeInteractionLayer;
	if (!layer?.interactionEl) return () => {};
	const update = () => {
		const target = layer.target;
		layer.interactionEl.toggleClass(className, !!target && isTarget(getNodeData(target)));
	};
	const observer = new MutationObserver(update);
	observer.observe(layer.interactionEl, { attributes: true, attributeFilter: ['style'] });
	update();
	return () => {
		observer.disconnect();
		layer.interactionEl.removeClass(className);
	};
}

export type NewNodeData = Omit<AllCanvasNodeData, 'id'> & { id?: string };

/**
 * Adds nodes to a live canvas, keeping any extra keys (such as `mapsidian`)
 * so they are saved to the `.canvas` file. The batch is one undo step and one
 * save, so a multi-part drawing can be undone as a whole.
 *
 * `data.id` may be left empty; a new id is generated.
 */
export function addNodesToCanvas(canvas: Canvas, dataList: NewNodeData[]): CanvasNode[] {
	const created: CanvasNode[] = [];

	for (const data of dataList) {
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
			created.push(node);
			continue;
		}

		// Fallback for Obsidian versions without createTextNode.
		if (typeof canvas.importData === 'function') {
			canvas.importData({ nodes: [full], edges: [] }, false);
		} else {
			const current = canvas.getData();
			canvas.setData({ ...current, nodes: [...current.nodes, full] });
		}
		const node = canvas.nodes.get(full.id);
		if (node) created.push(node);
	}

	canvas.pushHistory?.(canvas.getData());
	canvas.requestSave();
	return created;
}

/** Adds one node to a live canvas. */
export function addNodeToCanvas(canvas: Canvas, data: NewNodeData): CanvasNode | null {
	return addNodesToCanvas(canvas, [data])[0] ?? null;
}

/** Replaces a node's data, records an undo step and saves. */
export function updateNodeData(node: CanvasNode, data: AllCanvasNodeData): void {
	const { canvas } = node;
	node.setData({ ...data, id: node.id });
	canvas.pushHistory?.(canvas.getData());
	canvas.requestSave();
}

/** The selected nodes, in no particular order. */
export function getSelectedNodes(canvas: Canvas): CanvasNode[] {
	return Array.from(canvas.selection).filter((el): el is CanvasNode => 'nodeEl' in el);
}

/** Path of the `.canvas` file shown by this canvas, or '' if unknown. */
export function getCanvasFilePath(canvas: Canvas): string {
	return canvas.view?.file?.path ?? '';
}

/**
 * Listens for the right-click menu of a canvas node (an internal workspace
 * event that the public typings don't list). Pass the result to registerEvent.
 */
export function onCanvasNodeMenu(
	app: App,
	callback: (menu: Menu, node: CanvasNode) => void,
): EventRef {
	const workspace = app.workspace as unknown as {
		on(name: 'canvas:node-menu', cb: (menu: Menu, node: CanvasNode) => void): EventRef;
	};
	return workspace.on('canvas:node-menu', callback);
}
