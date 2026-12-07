import { Notice, setIcon, setTooltip } from 'obsidian';
import type MapSidianPlugin from '../../main';
import type { CanvasFeature } from '../feature';
import type { Canvas, CanvasNode, Position } from '../../canvas/types';
import { getNodeData, getSelectedNodes } from '../../canvas/canvas-utils';
import { ACTIVE_CLASS } from '../../tools/tool-manager';
import { getPointCenter, isPointData } from '../points/point-data';
import { isGridStrokeData } from './stroke-data';
import { wallSegment, type WallSegment } from './wall-overlap';

const BUTTON_CLASS = 'mapsidian-wall-mode-button';
/** How close a wall's end must be to another wall to count as touching, in px. */
const TOUCH_PAD = 1;
/** How close a dot's centre must be to a wall to sit on it, in px. */
const ON_WALL_PAD = 1.5;

interface Wall {
	node: CanvasNode;
	segment: WallSegment;
}

/**
 * How a press on a wall selects it. Walls are chains of small parts (see
 * grid-parts), so there are two useful ways to pick one:
 *
 * - **Single parts**: a press selects only the part under the pointer. Moving
 *   and deleting then act on those parts alone.
 * - **Whole walls**: a press selects every part of that wall that touches the
 *   pressed one, plus the dots sitting on those parts. Touching is geometry,
 *   not a stored group: parts connect by their shared grid points, so the
 *   wall keeps working after parts were moved, redrawn or reloaded.
 *
 * The mode is switched with a button in the canvas's bottom bar and kept in the
 * plugin settings, so it survives a reload. Default is single parts.
 */
export class WallSelectFeature implements CanvasFeature {
	readonly id = 'wall-select';

	private plugin!: MapSidianPlugin;
	private canvases = new Set<Canvas>();

	onload(plugin: MapSidianPlugin): void {
		this.plugin = plugin;
	}

	attachCanvas(canvas: Canvas): () => void {
		this.canvases.add(canvas);
		const button = this.addButton(canvas);

		const win = canvas.wrapperEl.ownerDocument.defaultView ?? window;
		const onPointerDown = (evt: PointerEvent) => this.onPointerDown(canvas, evt);
		const onPointerUp = (evt: PointerEvent) => this.onPointerUp(canvas, evt);
		// On the window, before Canvas's own listeners on the wrapper: a drag
		// that starts on a wall part must already have the whole wall selected,
		// or only the pressed part would move.
		win.addEventListener('pointerdown', onPointerDown, true);
		win.addEventListener('pointerup', onPointerUp, true);

		return () => {
			this.canvases.delete(canvas);
			button?.remove();
			win.removeEventListener('pointerdown', onPointerDown, true);
			win.removeEventListener('pointerup', onPointerUp, true);
		};
	}

	private onPointerDown(canvas: Canvas, evt: PointerEvent): void {
		if (!this.isConnectedMode() || evt.button !== 0 || canvas.readonly) return;
		// A drawing tool owns the press (it may even start a wall here).
		if (canvas.wrapperEl.classList.contains(ACTIVE_CLASS)) return;
		const node = wallAt(canvas, evt.target);
		if (!node) return;
		// Shift/Ctrl/Cmd add to the selection as usual; the wall is completed
		// after the click, in `onPointerUp`.
		if (evt.shiftKey || evt.ctrlKey || evt.metaKey) return;

		const selected = getSelectedNodes(canvas);
		if (selected.includes(node)) {
			// Already part of the selection: a drag must take the rest of the
			// wall along instead of leaving the other parts behind.
			this.addToSelection(canvas, this.wholeWall(canvas, [node]));
			return;
		}
		this.selectOnly(canvas, this.wholeWall(canvas, [node]));
	}

	private onPointerUp(canvas: Canvas, evt: PointerEvent): void {
		if (!this.isConnectedMode() || evt.button !== 0 || canvas.readonly) return;
		if (canvas.wrapperEl.classList.contains(ACTIVE_CLASS)) return;
		// Canvas applies the gesture's selection in its own handler, and the
		// stroke feature then narrows it to the lines the gesture touched. Look
		// again after both, and pull in the rest of every selected wall.
		window.setTimeout(() => this.expandSelected(canvas), 0);
		window.requestAnimationFrame(() => this.expandSelected(canvas));
	}

	/** Adds the parts and dots of every selected wall to the selection. */
	private expandSelected(canvas: Canvas): void {
		if (!this.isConnectedMode()) return;
		const walls = getSelectedNodes(canvas).filter((node) =>
			isGridStrokeData(getNodeData(node)),
		);
		if (!walls.length) return;
		this.addToSelection(canvas, this.wholeWall(canvas, walls));
	}

	/** The selected walls, their touching parts, and the dots sitting on them. */
	private wholeWall(canvas: Canvas, walls: CanvasNode[]): CanvasNode[] {
		const parts = this.connectedWalls(canvas, walls);
		const segments = this.walls(canvas)
			.filter((wall) => parts.includes(wall.node))
			.map((wall) => wall.segment);
		const dots: CanvasNode[] = [];
		if (segments.length) {
			for (const node of canvas.nodes.values()) {
				const data = getNodeData(node);
				if (!isPointData(data)) continue;
				const center = getPointCenter(data);
				if (segments.some((segment) => distanceToSegment(center, segment) <= ON_WALL_PAD)) {
					dots.push(node);
				}
			}
		}
		return [...parts, ...dots];
	}

	/** Every wall in the canvas. */
	private walls(canvas: Canvas): Wall[] {
		const walls: Wall[] = [];
		for (const node of canvas.nodes.values()) {
			const data = getNodeData(node);
			if (!isGridStrokeData(data)) continue;
			const segment = wallSegment(data);
			if (segment) walls.push({ node, segment });
		}
		return walls;
	}

	/** All parts of a wall, found by parts sharing a grid point. */
	private connectedWalls(canvas: Canvas, start: CanvasNode[]): CanvasNode[] {
		const walls = this.walls(canvas);
		const segments = new Map(walls.map((wall) => [wall.node, wall.segment]));
		const found = new Set<CanvasNode>();
		const queue = start.filter((node) => segments.has(node));
		for (const node of queue) found.add(node);

		while (queue.length) {
			const node = queue.pop();
			if (!node) break;
			const segment = segments.get(node);
			if (!segment) continue;
			for (const other of walls) {
				if (found.has(other.node)) continue;
				if (!segmentsTouch(segment, other.segment)) continue;
				found.add(other.node);
				queue.push(other.node);
			}
		}
		return [...found];
	}

	private selectOnly(canvas: Canvas, nodes: CanvasNode[]): void {
		if (typeof canvas.deselectAll === 'function') {
			canvas.deselectAll();
		} else {
			canvas.selection.clear();
			for (const node of canvas.nodes.values()) {
				node.nodeEl?.removeClass('is-selected', 'is-focused');
			}
		}
		this.addToSelection(canvas, nodes);
	}

	private addToSelection(canvas: Canvas, nodes: CanvasNode[]): void {
		for (const node of nodes) {
			if (canvas.selection.has(node)) continue;
			canvas.selection.add(node);
			node.nodeEl?.addClass('is-selected');
		}
	}

	private isConnectedMode(): boolean {
		return this.plugin.settings.wallSelection === 'connected';
	}

	private addButton(canvas: Canvas): HTMLElement | null {
		const menu = canvas.cardMenuEl;
		if (!menu) return null;
		const button = menu.createDiv({ cls: ['canvas-card-menu-button', BUTTON_CLASS] });
		button.addEventListener('click', () => this.toggleMode());
		this.renderButton(button);
		return button;
	}

	private renderButton(button: HTMLElement): void {
		const connected = this.isConnectedMode();
		setIcon(button, connected ? 'network' : 'mouse-pointer');
		button.toggleClass('is-active', connected);
		const label = connected
			? 'Wall selection: whole walls (click for single parts)'
			: 'Wall selection: single parts (click for whole walls)';
		setTooltip(button, label, { placement: 'top' });
		button.setAttr('aria-label', label);
	}

	private toggleMode(): void {
		const connected = this.isConnectedMode();
		this.plugin.settings.wallSelection = connected ? 'parts' : 'connected';
		void this.plugin.saveSettings();
		for (const canvas of this.canvases) {
			canvas.cardMenuEl
				?.querySelectorAll<HTMLElement>(`.${BUTTON_CLASS}`)
				.forEach((button) => this.renderButton(button));
		}
		new Notice(connected ? 'Wall selection: single parts.' : 'Wall selection: whole walls.');
	}
}

/** The grid wall part under the pointer, if any. */
function wallAt(canvas: Canvas, target: EventTarget | null): CanvasNode | null {
	const nodeEl = (target as HTMLElement | null)?.closest<HTMLElement>('.canvas-node');
	if (!nodeEl) return null;
	for (const node of canvas.nodes.values()) {
		if (node.nodeEl !== nodeEl) continue;
		return isGridStrokeData(getNodeData(node)) ? node : null;
	}
	return null;
}

/** True when a wall's end sits on the other wall. */
function segmentsTouch(one: WallSegment, other: WallSegment): boolean {
	return (
		distanceToSegment(one.a, other) <= TOUCH_PAD ||
		distanceToSegment(one.b, other) <= TOUCH_PAD ||
		distanceToSegment(other.a, one) <= TOUCH_PAD ||
		distanceToSegment(other.b, one) <= TOUCH_PAD
	);
}

/** Distance from a point to a segment, in canvas pixels. */
function distanceToSegment(point: Position, segment: WallSegment): number {
	const dx = segment.b.x - segment.a.x;
	const dy = segment.b.y - segment.a.y;
	const lengthSq = dx * dx + dy * dy;
	const t = lengthSq
		? Math.max(
				0,
				Math.min(
					1,
					((point.x - segment.a.x) * dx + (point.y - segment.a.y) * dy) / lengthSq,
				),
			)
		: 0;
	return Math.hypot(point.x - (segment.a.x + t * dx), point.y - (segment.a.y + t * dy));
}
