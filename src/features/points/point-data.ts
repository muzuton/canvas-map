import type { AllCanvasNodeData, CanvasTextData } from 'obsidian/canvas';
import type { Position } from '../../canvas/types';
import { MAPSIDIAN_KEY, getMapSidianMeta, type MapSidianMeta } from '../node-meta';

/**
 * A point: a small marker on the canvas.
 *
 * It is a normal text node with an empty text and a `mapsidian` key. The node
 * box is exactly the dot's size and its centre snaps to the point grid (40px by
 * default, configurable in settings), so a dot's centre sits on a grid
 * intersection, exactly where grid border walls meet; CSS adds a larger
 * invisible hit area, so the saved node stays small:
 *   {"id":"…","type":"text","text":"","x":-48,"y":-48,"width":16,"height":16,
 *    "color":"4","mapsidian":{"type":"point","v":1,"size":16}}
 *
 * A point linked to a note keeps the link in its text, as a wikilink, so the
 * file stays meaningful in core Canvas (the card shows a clickable link). The
 * note's vault path is stored as well, so the link can be rewritten when the
 * note is renamed:
 *   {…,"text":"[[Projects/Plan]]",
 *    "mapsidian":{"type":"point","v":1,"size":16,"file":"Projects/Plan.md"}}
 */
export interface PointMeta extends MapSidianMeta {
	type: 'point';
	/** Diameter of the dot, in canvas pixels. */
	size?: number;
	/** Vault path of the linked file, kept up to date when the file is renamed. */
	file?: string;
}

export type PointNodeData = CanvasTextData & { [MAPSIDIAN_KEY]: PointMeta };

export function isPointData(data: AllCanvasNodeData): data is PointNodeData {
	return getMapSidianMeta(data)?.type === 'point' && data.type === 'text';
}

/** The dot's diameter: the stored size, or the box size for older points. */
export function getPointSize(data: PointNodeData): number {
	const size = data[MAPSIDIAN_KEY].size;
	if (typeof size === 'number' && size > 0) return size;
	return Math.min(data.width, data.height);
}

/** Default spacing of the point grid, in canvas pixels. */
export const DEFAULT_POINT_GRID = 40;

/** Diameter of a point, in canvas pixels. Points have a fixed size. */
export const POINT_SIZE = 16;

/**
 * Rounds a canvas coordinate to the point grid. A grid of 0 (or less) means
 * no snapping: the value comes back unchanged.
 */
export function snapToPointGrid(value: number, grid: number): number {
	return grid > 0 ? Math.round(value / grid) * grid : value;
}

/**
 * Builds the JSON for a point centred on `center`, snapped to `grid`. The dot's
 * centre — not the node's top-left corner — is what sits on the grid, so dots
 * line up with the corners where grid border walls meet.
 */
export function createPointData(
	center: Position,
	color?: string,
	grid: number = DEFAULT_POINT_GRID,
): Omit<PointNodeData, 'id'> {
	const box = POINT_SIZE;
	const data: Omit<PointNodeData, 'id'> = {
		type: 'text',
		text: '',
		x: snapToPointGrid(center.x, grid) - box / 2,
		y: snapToPointGrid(center.y, grid) - box / 2,
		width: box,
		height: box,
		[MAPSIDIAN_KEY]: { type: 'point', v: 1, size: box },
	};
	if (color) data.color = color;
	return data;
}

/**
 * Builds the JSON for a point that is already linked to a file: the link is
 * written straight into the new node, so a row of dots (a dropped folder) can
 * arrive in one step instead of being linked one by one afterwards.
 */
export function createLinkedPointData(
	center: Position,
	linktext: string,
	filePath: string,
	color?: string,
	grid: number = DEFAULT_POINT_GRID,
): Omit<PointNodeData, 'id'> {
	const point = createPointData(center, color, grid);
	const meta: PointMeta = { type: 'point', v: 1, size: POINT_SIZE, file: filePath };
	return { ...point, text: `[[${linktext}]]`, [MAPSIDIAN_KEY]: meta };
}

/**
 * The node position that puts the centre of a `width` × `height` point box on
 * the nearest grid point. Used when a point is dragged: points snap by their
 * centre, so they keep sitting on the grid intersections.
 */
export function snapPointToGrid(
	x: number,
	y: number,
	width: number,
	height: number,
	grid: number,
): Position {
	return {
		x: snapToPointGrid(x + width / 2, grid) - width / 2,
		y: snapToPointGrid(y + height / 2, grid) - height / 2,
	};
}

/** Centre of a point's box, in canvas coordinates. */
export function getPointCenter(data: PointNodeData): Position {
	return { x: data.x + data.width / 2, y: data.y + data.height / 2 };
}

/** How many rings around a taken spot are searched before giving up. */
const MAX_FREE_RINGS = 24;

/** True when no dot in `taken` is closer to `spot` than a dot's own size. */
export function isSpotFree(spot: Position, taken: Position[], size = POINT_SIZE): boolean {
	return !taken.some((other) => Math.hypot(other.x - spot.x, other.y - spot.y) < size);
}

/**
 * The nearest grid point to `center` where no other dot sits. Two dots never
 * share a spot: when the nearest point is taken, the next free point on a ring
 * around it is used, so a second drop at the same place lands beside the first
 * instead of on top of it.
 */
export function findFreeSpot(
	center: Position,
	grid: number,
	taken: Position[],
	size = POINT_SIZE,
): Position {
	const step = grid > 0 ? grid : POINT_SIZE * 2;
	const start = {
		x: snapToPointGrid(center.x, grid),
		y: snapToPointGrid(center.y, grid),
	};
	const free = (spot: Position) => isSpotFree(spot, taken, size);
	if (free(start)) return start;

	for (let ring = 1; ring <= MAX_FREE_RINGS; ring++) {
		const candidates: Position[] = [];
		for (let dx = -ring; dx <= ring; dx++) {
			for (let dy = -ring; dy <= ring; dy++) {
				if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
				candidates.push({ x: start.x + dx * step, y: start.y + dy * step });
			}
		}
		candidates.sort(
			(a, b) =>
				Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y),
		);
		const spot = candidates.find(free);
		if (spot) return spot;
	}

	return start;
}

const WIKILINK = /^\s*\[\[([^\]|]+?)(?:\|[^\]]*)?\]\]\s*$/;

/** The link target of a linked point (e.g. "Projects/Plan"), or null for a plain dot. */
export function getPointLink(data: PointNodeData): string | null {
	const match = WIKILINK.exec(data.text ?? '');
	return match?.[1]?.trim() || null;
}

/** The vault path stored for a linked point, if it has one. */
export function getPointFile(data: PointNodeData): string | null {
	const file = data[MAPSIDIAN_KEY].file;
	return typeof file === 'string' && file ? file : null;
}

/** Point data linked to `linktext`, or turned back into a plain dot when null. */
export function withPointLink(
	data: PointNodeData,
	linktext: string | null,
	filePath?: string | null,
): PointNodeData {
	const meta: PointMeta = { ...data[MAPSIDIAN_KEY] };
	if (linktext && filePath) meta.file = filePath;
	else delete meta.file;
	return { ...data, text: linktext ? `[[${linktext}]]` : '', [MAPSIDIAN_KEY]: meta };
}
