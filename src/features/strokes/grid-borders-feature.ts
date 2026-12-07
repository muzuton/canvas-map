import type MapSidianPlugin from '../../main';
import type { CanvasFeature } from '../feature';
import type { CanvasTool } from '../../tools/tool';
import type { Canvas, Position } from '../../canvas/types';
import { addNodesToCanvas } from '../../canvas/canvas-utils';
import { DEFAULT_POINT_GRID, snapToPointGrid } from '../points/point-data';
import { createStrokeData } from './stroke-data';
import { renderStroke } from './stroke-renderer';
import { createStrokeDraft } from './stroke-draft';
import { gridParts, gridRuns, tracePath, traceStraight, type GridRun } from './grid-path';
import { removeOverlappingWalls } from './wall-overlap';

/**
 * Grid borders: walls drawn on the point grid, the way a map's regions are
 * outlined.
 *
 * Drag with the "Draw grid border" tool and the wall follows the pointer on the
 * grid, like the snake in Snake: it runs straight and turns 90°, and dragging
 * back over a run shortens it. Every grid step becomes its own border node, so
 * a wall is a chain of small parts from one grid point to the next: each part
 * has a thin, easy-to-grab box and can be moved, coloured or deleted on its own,
 * and a wall's parts can be selected together (see wall-select.ts).
 *
 * Grid borders are kept behind the dots, so points stay readable and clickable
 * on top of a wall.
 */
export class GridBordersFeature implements CanvasFeature {
	readonly id = 'grid-borders';

	private plugin!: MapSidianPlugin;
	private cancelBorder: (() => void) | null = null;

	private readonly drawTool: CanvasTool = {
		id: 'grid-border',
		name: 'Draw grid border',
		// Obsidian's icon ids keep the hyphens of Lucide's numbers: grid-3x-3.
		icon: 'grid-3x-3',
		// Drawing a wall should never select what is already there.
		blocksSelection: true,
		// A press on an existing wall or dot draws from there instead of
		// selecting it, so a wall can be continued from another wall's end.
		startsOnNodes: true,
		// Walls snap to this grid; show it under the pointer with the start point.
		gridSpacing: () => this.getGrid(),
		onEmptySpacePointerDown: (canvas, evt) => {
			if (canvas.readonly) return false;
			this.startBorder(canvas, evt);
			return true;
		},
		onDeactivate: () => this.cancelBorder?.(),
	};

	onload(plugin: MapSidianPlugin): void {
		this.plugin = plugin;
		plugin.tools.register(this.drawTool);
	}

	onunload(): void {
		this.cancelBorder?.();
	}

	/** The point grid in canvas pixels; 40 when points are placed freely. */
	private getGrid(): number {
		const { pointGrid } = this.plugin.settings;
		return pointGrid === 'off' ? DEFAULT_POINT_GRID : Number(pointGrid);
	}

	private startBorder(canvas: Canvas, evt: PointerEvent): void {
		this.cancelBorder?.();

		const grid = this.getGrid();
		const width = this.plugin.settings.gridBorderWidth;
		const draft = createStrokeDraft(canvas, width);
		const path: Position[] = [this.gridPoint(canvas.posFromEvt(evt), grid)];
		let frame = 0;

		const stop = () => {
			window.removeEventListener('pointermove', onMove, true);
			window.removeEventListener('pointerup', finish, true);
			window.removeEventListener('pointercancel', stop, true);
			if (frame) window.cancelAnimationFrame(frame);
			frame = 0;
			draft.remove();
			if (this.cancelBorder === stop) this.cancelBorder = null;
		};

		const finish = (event: PointerEvent) => {
			if (event.pointerId !== evt.pointerId) return;
			const parts = gridParts(gridRuns(path), grid);
			stop();
			if (parts.length) this.addRuns(canvas, parts, width);
		};

		const onMove = (event: PointerEvent) => {
			if (event.pointerId !== evt.pointerId) return;
			const target = this.gridPoint(canvas.posFromEvt(event), grid);
			// Ctrl/Cmd keeps the wall on a straight line: no 90° turns while it is
			// held. Releasing it leaves what was drawn and turns work again.
			if (event.ctrlKey || event.metaKey) traceStraight(path, target);
			else tracePath(path, target);
			if (!frame) {
				frame = window.requestAnimationFrame(() => {
					frame = 0;
					draft.update(path);
				});
			}
		};

		window.addEventListener('pointermove', onMove, true);
		window.addEventListener('pointerup', finish, true);
		window.addEventListener('pointercancel', stop, true);
		this.cancelBorder = stop;

		draft.update(path);
	}

	private gridPoint(point: Position, grid: number): Position {
		return {
			x: snapToPointGrid(point.x, grid),
			y: snapToPointGrid(point.y, grid),
		};
	}

	/** Adds one node per wall part, as a single change with one undo step. */
	private addRuns(canvas: Canvas, parts: GridRun[], width: number): void {
		const color = this.plugin.settings.strokeColor;
		const nodes = addNodesToCanvas(
			canvas,
			parts.map((part) => createStrokeData([part.start, part.end], width, color, true)),
		);
		for (const node of nodes) renderStroke(node);
		// No two walls on top of each other: a new wall that overlaps an older,
		// shorter one takes its place.
		removeOverlappingWalls(canvas, nodes);
	}
}
