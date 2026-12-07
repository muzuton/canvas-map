import type { AllCanvasNodeData } from 'obsidian/canvas';

/** CSS variable the dot and the line read their colour from. */
export const NODE_COLOR_VAR = '--mapsidian-node-color';

/** Preset canvas colours 1–6, as Obsidian's own (documented) canvas variables. */
const PRESET = /^[1-6]$/;
/** A custom colour picked for a card, stored as hex in the JSON. */
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * The CSS colour of a MapSidian node, taken from its saved canvas colour.
 *
 * Canvas itself paints a card's colour from the node's class, but a dot and a
 * drawn line have to paint it themselves. The preset colours come from
 * Obsidian's documented `--canvas-color-1` … `--canvas-color-6`, so themes and
 * the canvas palette still decide the exact shade; a custom colour is used as
 * it is stored. No colour means the theme accent, like any other card.
 */
export function nodeColor(data: AllCanvasNodeData): string {
	const color = data.color;
	if (typeof color === 'string') {
		if (PRESET.test(color)) return `var(--canvas-color-${color}, var(--interactive-accent))`;
		if (HEX.test(color)) return color;
	}
	return 'var(--interactive-accent)';
}

/** Hands the node's colour to `styles.css` through one custom property. */
export function applyNodeColor(nodeEl: HTMLElement, data: AllCanvasNodeData): void {
	nodeEl.style.setProperty(NODE_COLOR_VAR, nodeColor(data));
}
