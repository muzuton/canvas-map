import type { AllCanvasNodeData, CanvasTextData } from 'obsidian/canvas';
import type { Position } from '../../canvas/types';

/**
 * How MapSidian marks its own nodes in the `.canvas` JSON.
 *
 * Every MapSidian node is a normal JSON Canvas node with one extra key,
 * `mapsidian`, which core Canvas ignores but keeps when saving. Without the
 * plugin the file still opens; a point simply shows as a small card.
 *
 * A plain point:
 *   {"id":"…","type":"text","text":"","x":-8,"y":-8,"width":16,"height":16,
 *    "color":"4","mapsidian":{"type":"point","v":1}}
 *
 * A point linked to a note keeps the link in its text, as a wikilink. That way
 * the file stays meaningful in core Canvas (the card shows a clickable link):
 *   {…,"text":"[[Projects/Plan]]","mapsidian":{"type":"point","v":1}}
 */
export const MAPSIDIAN_KEY = 'mapsidian';

export interface MapSidianMeta {
	type: string;
	/** Schema version of this MapSidian node type. */
	v: number;
}

export interface PointMeta extends MapSidianMeta {
	type: 'point';
}

export type PointNodeData = CanvasTextData & { [MAPSIDIAN_KEY]: PointMeta };

export function getMapSidianMeta(data: AllCanvasNodeData): MapSidianMeta | null {
	const meta: unknown = data[MAPSIDIAN_KEY];
	if (meta && typeof meta === 'object' && typeof (meta as MapSidianMeta).type === 'string') {
		return meta as MapSidianMeta;
	}
	return null;
}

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

/** Point data linked to `linktext`, or turned back into a plain dot when null. */
export function withPointLink(data: PointNodeData, linktext: string | null): PointNodeData {
	return { ...data, text: linktext ? `[[${linktext}]]` : '' };
}
