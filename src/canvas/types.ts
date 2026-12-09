/**
 * Minimal typings for Obsidian's *internal* Canvas API.
 *
 * Obsidian only ships public types for the `.canvas` JSON format
 * (`obsidian/canvas`). The live canvas objects below are undocumented, so we
 * declare just what MapSidian uses and treat every member as possibly missing.
 * Keep all access to these objects inside `src/canvas/` so that a future
 * Obsidian change only needs fixing in one place.
 */
import type { ItemView, TFile } from 'obsidian';
import type { AllCanvasNodeData, CanvasData, CanvasEdgeData } from 'obsidian/canvas';

export interface Position {
	x: number;
	y: number;
}

export interface CanvasNode {
	id: string;
	canvas: Canvas;
	nodeEl: HTMLElement;
	/** The node's box; core Canvas listens for pointer events here. */
	containerEl?: HTMLElement;
	color: string;
	x: number;
	y: number;
	width: number;
	height: number;
	/** Keys from the JSON that core Canvas does not understand; it writes them back on save. */
	unknownData?: Record<string, unknown>;
	getData(): AllCanvasNodeData;
	setData(data: AllCanvasNodeData, addHistory?: boolean): void;
	/** Moves and resizes the node, updating its visible box as well. */
	moveAndResize?(bounds: { x: number; y: number; width: number; height: number }): void;
}

export interface CanvasEdge {
	id: string;
	getData(): CanvasEdgeData;
}

/** The hover/selection overlay that holds resize handles and connection points. */
export interface CanvasNodeInteractionLayer {
	interactionEl: HTMLElement;
	target: CanvasNode | null;
}

/**
 * The canvas view as Obsidian's drag manager sees it: it calls `handleDrop`
 * while an item is dragged over the view and when it is dropped there.
 */
export interface CanvasDropView {
	file?: TFile | null;
	handleDrop?(evt: DragEvent, draggable: unknown, isOver?: boolean): unknown;
}

export interface Canvas {
	view?: CanvasDropView;
	nodeInteractionLayer?: CanvasNodeInteractionLayer;
	nodes: Map<string, CanvasNode>;
	edges: Map<string, CanvasEdge>;
	selection: Set<CanvasNode | CanvasEdge>;
	readonly: boolean;
	wrapperEl: HTMLElement;
	canvasEl: HTMLElement;
	/** Snapping chosen in the canvas menu; ignored when missing. */
	options?: { snapToGrid: boolean; snapToObjects: boolean };
	/** Removes the alignment guides currently drawn while dragging. */
	clearSnapPoints?(): void;
	cardMenuEl?: HTMLElement;
	/** Centre of the viewport, in canvas coordinates. */
	x: number;
	y: number;
	/**
	 * Zoom as a power of two: 0 is 100 %, -1 is 50 %. Canvas sets it with
	 * `scale = Math.pow(2, zoom)` when it updates the viewport (app.js).
	 */
	zoom: number;
	/** The on-screen scale factor, 2 ** zoom (1 = 100 %). */
	scale?: number;

	getData(): CanvasData;
	setData(data: CanvasData): void;
	importData?(data: Pick<CanvasData, 'nodes' | 'edges'>, clearCanvas?: boolean): void;
	createTextNode?(options: Record<string, unknown>): CanvasNode;
	/** Takes one node off the canvas, with its edges. */
	removeNode?(node: CanvasNode): void;
	pushHistory?(data: CanvasData): void;
	requestSave: (this: Canvas) => void;
	posFromEvt(event: MouseEvent): Position;
	posCenter?(): Position;
	deselectAll?(): void;
	selectOnly?(element: CanvasNode | CanvasEdge): void;
}

export interface CanvasView extends ItemView {
	canvas: Canvas;
}
