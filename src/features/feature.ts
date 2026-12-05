import type MapSidianPlugin from '../main';
import type { Canvas, CanvasNode } from '../canvas/types';

/**
 * A self-contained piece of MapSidian functionality (points, link maps,
 * drawn lines, ...). Register new features in `src/features/index.ts`.
 */
export interface CanvasFeature {
	/** Stable id, used for logging and CSS hooks. */
	readonly id: string;

	/** Called once when the plugin loads: register commands, events, etc. */
	onload?(plugin: MapSidianPlugin): void;

	/**
	 * Called once for every canvas that opens while the plugin is loaded.
	 * Return a function to undo whatever was attached; it runs when the canvas
	 * closes or the plugin unloads.
	 */
	attachCanvas?(canvas: Canvas): (() => void) | void;

	/**
	 * Called whenever a node element appears or the canvas is refreshed.
	 * Use it to add CSS classes or small DOM tweaks to nodes this feature owns.
	 * Must be idempotent.
	 */
	decorateNode?(node: CanvasNode): void;

	/** Called when the plugin unloads. */
	onunload?(): void;
}
