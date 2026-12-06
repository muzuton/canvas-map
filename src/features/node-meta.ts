import type { AllCanvasNodeData } from 'obsidian/canvas';

/**
 * How MapSidian marks its own nodes in the `.canvas` JSON.
 *
 * Every MapSidian node is a normal JSON Canvas node with one extra key,
 * `mapsidian`, which core Canvas ignores but keeps when saving. Without the
 * plugin the file still opens; the node simply shows as a small card.
 */
export const MAPSIDIAN_KEY = 'mapsidian';

export interface MapSidianMeta {
	type: string;
	/** Schema version of this MapSidian node type. */
	v: number;
}

export function getMapSidianMeta(data: AllCanvasNodeData): MapSidianMeta | null {
	const meta: unknown = data[MAPSIDIAN_KEY];
	if (meta && typeof meta === 'object' && typeof (meta as MapSidianMeta).type === 'string') {
		return meta as MapSidianMeta;
	}
	return null;
}
