import type { AllCanvasNodeData, CanvasTextData } from 'obsidian/canvas';
import type { Position } from '../../canvas/types';
import { MAPSIDIAN_KEY, getMapSidianMeta, type MapSidianMeta } from '../node-meta';

/**
 * A point: a small marker on the canvas.
 *
 * It is a normal text node with an empty text and a `mapsidian` key:
 *   {"id":"…","type":"text","text":"","x":-8,"y":-8,"width":16,"height":16,
 *    "color":"4","mapsidian":{"type":"point","v":1}}
 *
 * A point linked to a note keeps the link in its text, as a wikilink, so the
 * file stays meaningful in core Canvas (the card shows a clickable link). The
 * note's vault path is stored as well, so the link can be rewritten when the
 * note is renamed:
 *   {…,"text":"[[Projects/Plan]]",
 *    "mapsidian":{"type":"point","v":1,"file":"Projects/Plan.md"}}
 */
export interface PointMeta extends MapSidianMeta {
	type: 'point';
	/** Vault path of the linked file, kept up to date when the file is renamed. */
	file?: string;
}

export type PointNodeData = CanvasTextData & { [MAPSIDIAN_KEY]: PointMeta };

export function isPointData(data: AllCanvasNodeData): data is PointNodeData {
	return getMapSidianMeta(data)?.type === 'point' && data.type === 'text';
}

/** Builds the JSON for a point centred on `center`. */
export function createPointData(
	center: Position,
	size: number,
	color?: string,
): Omit<PointNodeData, 'id'> {
	const data: Omit<PointNodeData, 'id'> = {
		type: 'text',
		text: '',
		x: Math.round(center.x - size / 2),
		y: Math.round(center.y - size / 2),
		width: size,
		height: size,
		[MAPSIDIAN_KEY]: { type: 'point', v: 1 },
	};
	if (color) data.color = color;
	return data;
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
