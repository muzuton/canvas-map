import type { Canvas } from '../canvas/types';

/**
 * A canvas tool: a mode the user switches on (from the toolbar or a command)
 * that changes what clicking the canvas does, like "place points" or, later,
 * "draw lines". Only one tool is active at a time. Escape always switches the
 * active tool off; tools do not need to handle that themselves.
 */
export interface CanvasTool {
	/** Stable id, used in command ids and CSS classes. */
	readonly id: string;
	/** Short label, shown as the toolbar tooltip. */
	readonly name: string;
	/** Lucide icon id for the toolbar button. */
	readonly icon: string;

	/**
	 * Called on a primary-button press on empty canvas space while this tool is
	 * active. Return true if the tool handled it; core Canvas then ignores it.
	 */
	onEmptySpacePointerDown?(canvas: Canvas, evt: PointerEvent): boolean;

	/**
	 * While this tool is active, presses on cards, borders and arrows do not
	 * select them: the tool draws on the canvas, so picking something up by
	 * mistake should be impossible. Use it for tools that only work on empty
	 * space. An existing selection is cleared when the tool is switched on,
	 * and if something still ends up selected the tool switches itself off.
	 */
	blocksSelection?: boolean;

	/**
	 * A press on a card, dot or wall also starts this tool's action, at that
	 * place, instead of selecting what was pressed. Use it for a tool that has
	 * to continue from something already drawn: a wall drawn on from the end of
	 * another wall, or a border drawn over a card.
	 */
	startsOnNodes?: boolean;

	/**
	 * Spacing of the grid this tool works on, in canvas pixels. While the tool
	 * is active the canvas shows that grid around the pointer as a hint, with
	 * the nearest grid point highlighted. Return 0 (or leave this out) for no
	 * hint.
	 */
	gridSpacing?(): number;

	onActivate?(): void;
	onDeactivate?(): void;
}
