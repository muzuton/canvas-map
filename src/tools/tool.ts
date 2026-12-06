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

	onActivate?(): void;
	onDeactivate?(): void;
}
