import type { AllCanvasNodeData, CanvasTextData } from 'obsidian/canvas';
import type { Position } from '../../canvas/types';

/**
 * How MapSidian marks its own nodes in the `.canvas` JSON.
 *
 * Every MapSidian node is a normal JSON Canvas node with one extra key,
 * `mapsidian`, which core Canvas ignores but keeps when saving. Without the
 * plugin the file still opens; a point simply shows as a small empty card.
 *
 * Example point:
 *   {"id":"…","type":"text","text":"","x":-8,"y":-8,"width":16,"height":16,
 *    "color":"4","mapsidian":{"type":"point","v":1}}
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
	return getMapSidianMeta(data)?.type === 'point';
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
