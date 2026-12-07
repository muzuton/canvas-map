import type { AllCanvasNodeData, CanvasTextData } from 'obsidian/canvas';
import type { Position } from '../../canvas/types';
import { MAPSIDIAN_KEY, getMapSidianMeta, type MapSidianMeta } from '../node-meta';

/** Free space kept around the drawing, in canvas pixels, so the line is not clipped. */
const PADDING = 2;
/** Smallest node edge, so a perfectly straight border is still a node. */
const MIN_SIZE = 2;

/**
 * A border drawn by hand with the "Draw border" tool.
 *
 * It is a normal text node with an empty text and a `mapsidian` key holding the
 * points in the node's *local* coordinates. Moving the node therefore moves the
 * border without touching the points, and the file stays valid JSON Canvas.
 */
export interface StrokeMeta extends MapSidianMeta {
	type: 'stroke';
	/** Points in local coordinates: add the node's x/y to get canvas coordinates. */
	points: [number, number][];
	/** Line width in canvas pixels. */
	width: number;
	/** Size of the drawing. If the node is stretched later, the drawing scales with it. */
	w: number;
	h: number;
	/** True for a wall drawn on the point grid; each straight run is its own node. */
	grid?: boolean;
}

export type StrokeNodeData = CanvasTextData & { [MAPSIDIAN_KEY]: StrokeMeta };

export function isStrokeData(data: AllCanvasNodeData): data is StrokeNodeData {
	return getMapSidianMeta(data)?.type === 'stroke' && data.type === 'text';
}

/** True for a wall made with the grid border tool. */
export function isGridStrokeData(data: AllCanvasNodeData): data is StrokeNodeData {
	return isStrokeData(data) && data[MAPSIDIAN_KEY].grid === true;
}

/** Builds the JSON for a border through `points` (canvas coordinates). */
export function createStrokeData(
	points: Position[],
	width: number,
	color?: string,
	grid = false,
): Omit<StrokeNodeData, 'id'> {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const point of points) {
		minX = Math.min(minX, point.x);
		minY = Math.min(minY, point.y);
		maxX = Math.max(maxX, point.x);
		maxY = Math.max(maxY, point.y);
	}

	const pad = width / 2 + PADDING;
	const x = Math.round(minX - pad);
	const y = Math.round(minY - pad);
	const w = Math.max(MIN_SIZE, Math.ceil(maxX + pad) - x);
	const h = Math.max(MIN_SIZE, Math.ceil(maxY + pad) - y);

	const data: Omit<StrokeNodeData, 'id'> = {
		type: 'text',
		text: '',
		x,
		y,
		width: w,
		height: h,
		[MAPSIDIAN_KEY]: {
			type: 'stroke',
			v: 1,
			points: points.map((point) => [round(point.x - x), round(point.y - y)] as [number, number]),
			width,
			w,
			h,
			...(grid ? { grid: true } : {}),
		},
	};
	if (color) data.color = color;
	return data;
}

/** The SVG `d` attribute for a polyline through `points`. */
export function strokePath(points: [number, number][]): string {
	return points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
}

function round(value: number): number {
	return Math.round(value * 10) / 10;
}
