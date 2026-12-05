/**
 * Minimal typings for Obsidian's *internal* Canvas API.
 *
 * Obsidian only ships public types for the `.canvas` JSON format
 * (`obsidian/canvas`). The live canvas objects below are undocumented, so we
 * declare just what MapSidian uses and treat every member as possibly missing.
 * Keep all access to these objects inside `src/canvas/` so that a future
 * Obsidian change only needs fixing in one place.
 */
import type { ItemView } from 'obsidian';
import type { AllCanvasNodeData, CanvasData, CanvasEdgeData } from 'obsidian/canvas';

export interface Position {
	x: number;
	y: number;
}

export interface CanvasNode {
	id: string;
	canvas: Canvas;
	nodeEl: HTMLElement;
	x: number;
	y: number;
	width: number;
	height: number;
	/** Keys from the JSON that core Canvas does not understand; it writes them back on save. */
	unknownData?: Record<string, unknown>;
	getData(): AllCanvasNodeData;
	setData(data: AllCanvasNodeData, addHistory?: boolean): void;
}

export interface CanvasEdge {
	id: string;
	getData(): CanvasEdgeData;
}

export interface Canvas {
	nodes: Map<string, CanvasNode>;
	edges: Map<string, CanvasEdge>;
	selection: Set<CanvasNode | CanvasEdge>;
	readonly: boolean;
	wrapperEl: HTMLElement;
	canvasEl: HTMLElement;
	cardMenuEl?: HTMLElement;
	/** Centre of the viewport, in canvas coordinates. */
	x: number;
	y: number;
	zoom: number;

	getData(): CanvasData;
	setData(data: CanvasData): void;
	importData?(data: Pick<CanvasData, 'nodes' | 'edges'>, clearCanvas?: boolean): void;
	createTextNode?(options: Record<string, unknown>): CanvasNode;
	pushHistory?(data: CanvasData): void;
	requestSave(): void;
	posFromEvt(event: MouseEvent): Position;
	posCenter?(): Position;
	deselectAll?(): void;
	selectOnly?(element: CanvasNode | CanvasEdge): void;
}

export interface CanvasView extends ItemView {
	canvas: Canvas;
}
