import type MapSidianPlugin from '../../main';
import type { CanvasFeature } from '../feature';
import type { CanvasTool } from '../../tools/tool';
import type { Canvas, CanvasNode, Position } from '../../canvas/types';
import { addNodeToCanvas, getNodeData, watchInteractionTarget } from '../../canvas/canvas-utils';
import { createStrokeData, isStrokeData } from './stroke-data';
import { renderStroke, STROKE_TARGET_CLASS } from './stroke-renderer';
import { strokeHitDistance, strokeTouchesArea, type Area } from './stroke-hit';
import { createStrokeDraft } from './stroke-draft';

/** Minimum distance between recorded points, in canvas pixels. */
const POINT_SPACING = 2;
/** Upper bound per border, so a very long stroke cannot bloat the file. */
const MAX_POINTS = 4000;

/**
 * Borders: freehand lines drawn on the canvas, like the outline of a region on
 * a map. Unlike canvas edges they do not connect nodes and do not form arrows.
 *
 * - "Draw border" tool (toolbar button or command): drag on empty canvas space
 *   to draw; release to finish. Escape switches the tool off (and cancels a
 *   border that is being drawn).
 * - A border is its own node: select it, move it or delete it like any card,
 *   and colour it with the core color picker. Its thickness and default colour
 *   are in the plugin settings.
 */
export class StrokesFeature implements CanvasFeature {
	readonly id = 'strokes';

	private plugin!: MapSidianPlugin;
	private cancelStroke: (() => void) | null = null;

	private readonly drawTool: CanvasTool = {
		id: 'border',
		name: 'Draw border',
		icon: 'pencil',
		// Drawing a border should never select what is already there.
		blocksSelection: true,
		onEmptySpacePointerDown: (canvas, evt) => {
			if (canvas.readonly) return false;
			this.startStroke(canvas, evt);
			return true;
		},
		onDeactivate: () => this.cancelStroke?.(),
	};

	onload(plugin: MapSidianPlugin): void {
		this.plugin = plugin;
		plugin.tools.register(this.drawTool);
	}

	onunload(): void {
		this.cancelStroke?.();
	}

	attachCanvas(canvas: Canvas): () => void {
		const cleanups: (() => void)[] = [
			// A border keeps its thickness and takes no arrows, like points and
			// walls: hide the resize handles and connection points over a line.
			watchInteractionTarget(canvas, isStrokeData, STROKE_TARGET_CLASS),
		];

		// A border's node box covers everything inside its outline, so a press
		// inside it (or a selection dragged over it) would select the border
		// together with the element that was meant. Only the line itself, with a
		// small offset, selects it: after the gesture, the borders it did not
		// touch are taken back out of the selection.
		let pressedAt: Position | null = null;

		const onPointerDown = (evt: PointerEvent) => {
			pressedAt = evt.button === 0 && !canvas.readonly ? canvas.posFromEvt(evt) : null;
		};

		const onPointerUp = (evt: PointerEvent) => {
			const from = pressedAt;
			pressedAt = null;
			if (!from || evt.button !== 0) return;
			const area = areaBetween(from, canvas.posFromEvt(evt));
			// Canvas applies the gesture's selection in its own handler; look again
			// once it has, and once more after it has drawn that selection.
			window.setTimeout(() => this.keepSelectionOnLines(canvas, area), 0);
			window.requestAnimationFrame(() => this.keepSelectionOnLines(canvas, area));
		};

		canvas.wrapperEl.addEventListener('pointerdown', onPointerDown, { capture: true });
		canvas.wrapperEl.addEventListener('pointerup', onPointerUp, { capture: true });
		cleanups.push(() => {
			canvas.wrapperEl.removeEventListener('pointerdown', onPointerDown, { capture: true });
			canvas.wrapperEl.removeEventListener('pointerup', onPointerUp, { capture: true });
		});

		return () => cleanups.forEach((fn) => fn());
	}

	decorateNode(node: CanvasNode): void {
		renderStroke(node);
	}

	/**
	 * Deselects every border whose line is not within the hit offset of `area`.
	 * A border selected by clicking its line stays selected; one that was only
	 * inside the drag, or under the pointer's box, does not.
	 */
	private keepSelectionOnLines(canvas: Canvas, area: Area): void {
		const selection = canvas.selection;
		if (!selection?.size) return;
		for (const element of Array.from(selection)) {
			if (!('nodeEl' in element)) continue;
			const data = getNodeData(element);
			if (!isStrokeData(data)) continue;
			// The same distance the invisible click copy of the line covers, so a
			// border that was hit stays selected instead of being dropped again.
			if (strokeTouchesArea(data, area, strokeHitDistance(data))) continue;
			selection.delete(element);
			element.nodeEl?.removeClass('is-selected', 'is-focused');
		}
	}

	private startStroke(canvas: Canvas, evt: PointerEvent): void {
		this.cancelStroke?.();

		const { strokeWidth } = this.plugin.settings;
		const draft = createStrokeDraft(canvas, strokeWidth);
		const points: Position[] = [canvas.posFromEvt(evt)];
		let frame = 0;

		const finish = (event: PointerEvent) => {
			if (event.pointerId !== evt.pointerId) return;
			const drawn = points.slice();
			stop();
			this.addStroke(canvas, drawn);
		};

		const stop = () => {
			window.removeEventListener('pointermove', onMove, true);
			window.removeEventListener('pointerup', finish, true);
			window.removeEventListener('pointercancel', stop, true);
			if (frame) window.cancelAnimationFrame(frame);
			frame = 0;
			draft.remove();
			if (this.cancelStroke === stop) this.cancelStroke = null;
		};

		const onMove = (event: PointerEvent) => {
			if (event.pointerId !== evt.pointerId) return;
			const point = canvas.posFromEvt(event);
			const last = points[points.length - 1];
			if (!last || points.length >= MAX_POINTS) return;
			if (Math.hypot(point.x - last.x, point.y - last.y) < POINT_SPACING) return;
			points.push(point);
			if (!frame) {
				frame = window.requestAnimationFrame(() => {
					frame = 0;
					draft.update(points);
				});
			}
		};

		window.addEventListener('pointermove', onMove, true);
		window.addEventListener('pointerup', finish, true);
		window.addEventListener('pointercancel', stop, true);
		this.cancelStroke = stop;

		draft.update(points);
	}

	private addStroke(canvas: Canvas, points: Position[]): void {
		if (points.length < 2) return;
		const { strokeWidth, strokeColor } = this.plugin.settings;
		const node = addNodeToCanvas(canvas, createStrokeData(points, strokeWidth, strokeColor));
		if (node) renderStroke(node);
	}
}

/** The rectangle between two canvas points; a click has no size. */
function areaBetween(a: Position, b: Position): Area {
	return {
		x: Math.min(a.x, b.x),
		y: Math.min(a.y, b.y),
		width: Math.abs(a.x - b.x),
		height: Math.abs(a.y - b.y),
	};
}
