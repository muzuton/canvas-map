import type { AllCanvasNodeData } from 'obsidian/canvas';
import type MapSidianPlugin from '../main';
import type { CanvasFeature } from './feature';
import type { Canvas, CanvasNode, Position } from '../canvas/types';
import { getNodeData, getSelectedNodes } from '../canvas/canvas-utils';
import { MAPSIDIAN_KEY } from './node-meta';
import {
	DEFAULT_POINT_GRID,
	findFreeSpot,
	getPointCenter,
	getPointSize,
	isPointData,
	snapToPointGrid,
} from './points/point-data';
import { isGridStrokeData, type StrokeNodeData } from './strokes/stroke-data';
import { removeOverlappingWalls } from './strokes/wall-overlap';

/** Pointer travel, in screen pixels, for a press to count as a drag. */
const DRAG_SLOP = 2;

/**
 * Snapping while a canvas selection is dragged.
 *
 * When a drag starts on a dot or a grid wall — or on any element of a selection
 * that contains one — Canvas's own grid/object snapping is switched off for the
 * drag, so its alignment guides cannot pull the moved elements off the grid, and
 * the dropped selection is snapped by MapSidian instead:
 *
 * - every dot goes to the nearest free grid point (by its centre, as when one
 *   dot is dragged), so two dots never end up on the same spot;
 * - every grid wall goes to the nearest grid line in both directions, so its
 *   line sits on the grid again, whether it was dragged alone or in a group;
 * - everything else in the selection (freehand borders, cards, images, edges'
 *   nodes) keeps exactly the position Canvas gave it.
 *
 * Each element snaps on its own, so a mixed group is rearranged to the grid
 * rather than moved by one shared offset.
 */
export class GridSnapFeature implements CanvasFeature {
	readonly id = 'grid-snap';

	private plugin!: MapSidianPlugin;

	onload(plugin: MapSidianPlugin): void {
		this.plugin = plugin;
	}

	attachCanvas(canvas: Canvas): () => void {
		let drag: { cleanup(): void } | null = null;

		const onPointerDown = (evt: PointerEvent) => {
			if (evt.button !== 0 || canvas.readonly) return;
			const target = evt.target as HTMLElement | null;
			const nodeEl = target?.closest<HTMLElement>('.canvas-node');
			if (!nodeEl) return;
			const pressed = nodeAt(canvas, nodeEl);
			if (!pressed) return;
			drag?.cleanup();
			drag = this.beginDrag(canvas, pressed, evt);
		};
		canvas.canvasEl?.addEventListener('pointerdown', onPointerDown, true);

		return () => {
			canvas.canvasEl?.removeEventListener('pointerdown', onPointerDown, true);
			drag?.cleanup();
			drag = null;
		};
	}

	/**
	 * Starts watching one drag. Returns null when nothing in the drag snaps, so
	 * Canvas keeps its normal behaviour for cards and freehand borders.
	 */
	private beginDrag(
		canvas: Canvas,
		pressed: CanvasNode,
		evt: PointerEvent,
	): { cleanup(): void } | null {
		// A press inside the selection drags that selection; a press on anything
		// else lets Canvas replace the selection with the pressed element, so
		// only that element is considered.
		const selected = getSelectedNodes(canvas);
		const moving = selected.includes(pressed) ? selected : [pressed];
		const snapping = moving.filter((node) => this.gridFor(node) > 0);
		if (!snapping.length) return null;

		const spacing = snapping.some((node) => isGridStrokeData(getNodeData(node)))
			? this.wallGrid()
			: this.pointGrid();
		// Show the grid the dropped elements will sit on, as a single dot's drag
		// does, so the snap lands where it looks.
		this.plugin.tools.showGridHint(canvas, spacing, evt);

		const options = canvas.options;
		const previous = options
			? { snapToGrid: options.snapToGrid, snapToObjects: options.snapToObjects }
			: null;
		if (options) {
			options.snapToGrid = false;
			options.snapToObjects = false;
		}
		canvas.clearSnapPoints?.();

		const start = { x: evt.clientX, y: evt.clientY };
		let done = false;

		const cleanup = () => {
			if (done) return;
			done = true;
			this.plugin.tools.hideGridHint(canvas);
			window.removeEventListener('pointerup', finish, true);
			window.removeEventListener('pointercancel', finish, true);
			// Canvas finishes its drag after this capture listener. Give the
			// snapping state back once it has, so its own guides do not move the
			// dropped nodes away from the grid on the way out.
			window.setTimeout(() => {
				if (options && previous) {
					options.snapToGrid = previous.snapToGrid;
					options.snapToObjects = previous.snapToObjects;
				}
			}, 0);
		};

		const finish = (event: PointerEvent) => {
			if (event.pointerId !== evt.pointerId) return;
			const moved =
				Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_SLOP;
			cleanup();
			// A click, not a drag: leave everything where it is.
			if (!moved) return;
			// Let Canvas finish the drag before writing the snapped positions; the
			// second pass catches a position Canvas applies one frame later.
			window.setTimeout(() => this.snapNodes(canvas, snapping), 0);
			window.requestAnimationFrame(() => this.snapNodes(canvas, snapping));
		};

		window.addEventListener('pointerup', finish, true);
		window.addEventListener('pointercancel', finish, true);
		return { cleanup };
	}

	/** Snaps each dot and wall of the dragged group; other nodes are untouched. */
	private snapNodes(canvas: Canvas, nodes: CanvasNode[]): void {
		const moving = new Set(nodes);
		// Dots that stay put keep their spots: a dragged dot goes around them.
		const taken = [...canvas.nodes.values()]
			.filter((node) => !moving.has(node))
			.map((node) => getNodeData(node))
			.filter(isPointData)
			.map(getPointCenter);

		let changed = false;
		const walls: CanvasNode[] = [];
		for (const node of nodes) {
			if (this.snapNode(node, taken)) changed = true;
			if (isGridStrokeData(getNodeData(node))) walls.push(node);
		}
		if (changed) canvas.requestSave();
		// A wall dragged onto another one replaces it when it is the longer one.
		if (walls.length) removeOverlappingWalls(canvas, walls);
	}

	private snapNode(node: CanvasNode, taken: Position[]): boolean {
		const data = getNodeData(node);
		if (isPointData(data)) {
			const size = getPointSize(data);
			const spot = findFreeSpot(getPointCenter(data), this.pointGrid(), taken, size);
			taken.push(spot);
			const pos = { x: spot.x - data.width / 2, y: spot.y - data.height / 2 };
			return this.moveTo(node, data, pos);
		}
		if (isGridStrokeData(data)) {
			const pos = this.snappedWallPosition(data, this.wallGrid());
			return pos ? this.moveTo(node, data, pos) : false;
		}
		return false;
	}

	/**
	 * A wall's position with its first point on the nearest grid intersection.
	 * Every grid wall is one straight run whose ends were on the grid when it was
	 * drawn, so snapping its first point puts the whole line back on the grid.
	 */
	private snappedWallPosition(data: StrokeNodeData, grid: number): Position | null {
		const meta = data[MAPSIDIAN_KEY];
		const [first] = meta.points;
		if (!first) return null;
		// The line scales with the node if an older wall was stretched.
		const scaleX = meta.w > 0 ? data.width / meta.w : 1;
		const scaleY = meta.h > 0 ? data.height / meta.h : 1;
		const offsetX = first[0] * scaleX;
		const offsetY = first[1] * scaleY;
		return {
			x: snapToPointGrid(data.x + offsetX, grid) - offsetX,
			y: snapToPointGrid(data.y + offsetY, grid) - offsetY,
		};
	}

	private moveTo(node: CanvasNode, data: AllCanvasNodeData, pos: Position): boolean {
		if (pos.x === data.x && pos.y === data.y) return false;
		node.setData({ ...data, x: pos.x, y: pos.y }, false);
		// Older Obsidian versions only move the visible box in this call.
		if (node.x !== pos.x || node.y !== pos.y) {
			node.moveAndResize?.({ x: pos.x, y: pos.y, width: data.width, height: data.height });
		}
		return true;
	}

	/** The grid this node snaps to, or 0 when it does not snap at all. */
	private gridFor(node: CanvasNode): number {
		const data = getNodeData(node);
		if (isGridStrokeData(data)) return this.wallGrid();
		return isPointData(data) ? this.pointGrid() : 0;
	}

	/** The point grid in canvas pixels, or 0 when points are placed freely. */
	private pointGrid(): number {
		const { pointGrid } = this.plugin.settings;
		return pointGrid === 'off' ? 0 : Number(pointGrid);
	}

	/** Walls always live on a grid: the point grid, or 40 px when it is off. */
	private wallGrid(): number {
		return this.pointGrid() || DEFAULT_POINT_GRID;
	}
}

function nodeAt(canvas: Canvas, nodeEl: HTMLElement): CanvasNode | null {
	for (const node of canvas.nodes.values()) {
		if (node.nodeEl === nodeEl) return node;
	}
	return null;
}
