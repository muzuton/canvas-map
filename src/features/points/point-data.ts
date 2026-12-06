import type { AllCanvasNodeData, CanvasTextData } from 'obsidian/canvas';
import type { Position } from '../../canvas/types';
import { MAPSIDIAN_KEY, getMapSidianMeta, type MapSidianMeta } from '../node-meta';

/**
 * A point: a small marker on the canvas.
 *
 * It is a normal text node with an empty text and a `mapsidian` key. The node
 * box is larger than the dot (`size`), so Canvas's four edge handles sit away
 * from the dot instead of on top of it:
 *   {"id":"…","type":"text","text":"","x":-20,"y":-20,"width":40,"height":40,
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

/** Free space around the dot inside the node box, in canvas pixels. */
export const POINT_PADDING = 12;
/** Size of a linked point's note symbol, relative to the dot. */
export const LINKED_SCALE = 2;

export function isPointData(data: AllCanvasNodeData): data is PointNodeData {
	return getMapSidianMeta(data)?.type === 'point' && data.type === 'text';
}

/** The dot's diameter: the stored size, or the box size for older points. */
export function getPointSize(data: PointNodeData): number {
	const size = data[MAPSIDIAN_KEY].size;
	if (typeof size === 'number' && size > 0) return size;
	return Math.min(data.width, data.height);
}

/** Side length of the node box that holds a dot (or a note symbol) of `size`. */
export function pointBoxSize(size: number, linked: boolean): number {
	const diameter = linked ? size * LINKED_SCALE : size;
	return Math.round(diameter) + POINT_PADDING * 2;
}

/** Builds the JSON for a point centred on `center`. */
export function createPointData(
	center: Position,
	size: number,
	color?: string,
): Omit<PointNodeData, 'id'> {
	const box = pointBoxSize(size, false);
	const data: Omit<PointNodeData, 'id'> = {
		type: 'text',
		text: '',
		x: Math.round(center.x - box / 2),
		y: Math.round(center.y - box / 2),
		width: box,
		height: box,
		[MAPSIDIAN_KEY]: { type: 'point', v: 1, size },
	};
	if (color) data.color = color;
	return data;
}

/**
 * Fits the node box around the dot for the current link state, keeping the
 * dot in place. Used when a point is linked, unlinked, resized by hand or
 * saved by an older version.
 */
export function withPointGeometry(data: PointNodeData, linked: boolean): PointNodeData {
	const size = getPointSize(data);
	const box = pointBoxSize(size, linked);
	const centerX = data.x + data.width / 2;
	const centerY = data.y + data.height / 2;
	return {
		...data,
		x: Math.round(centerX - box / 2),
		y: Math.round(centerY - box / 2),
		width: box,
		height: box,
		[MAPSIDIAN_KEY]: { ...data[MAPSIDIAN_KEY], size },
	};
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
