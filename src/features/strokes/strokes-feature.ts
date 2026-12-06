import type MapSidianPlugin from '../../main';
import type { CanvasFeature } from '../feature';
import type { CanvasTool } from '../../tools/tool';
import type { Canvas, CanvasNode, Position } from '../../canvas/types';
import { addNodeToCanvas } from '../../canvas/canvas-utils';
import { createStrokeData } from './stroke-data';
import { renderStroke } from './stroke-renderer';

/** Minimum distance between recorded points, in canvas pixels. */
const POINT_SPACING = 2;
/** Upper bound per border, so a very long stroke cannot bloat the file. */
const MAX_POINTS = 4000;
const SVG_NS = 'http://www.w3.org/2000/svg';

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

	decorateNode(node: CanvasNode): void {
		renderStroke(node);
	}

	private startStroke(canvas: Canvas, evt: PointerEvent): void {
		this.cancelStroke?.();

		const { strokeWidth } = this.plugin.settings;
		const draft = createDraft(canvas, strokeWidth);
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

interface StrokeDraft {
	update(points: Position[]): void;
	remove(): void;
}

/** The line shown while dragging, in canvas coordinates so it pans and zooms with the map. */
function createDraft(canvas: Canvas, width: number): StrokeDraft {
	const el = canvas.canvasEl.createDiv({ cls: 'mapsidian-stroke-draft' });
	el.style.setProperty('--mapsidian-stroke-width', `${width}`);
	const svg = document.createElementNS(SVG_NS, 'svg');
	svg.setAttribute('preserveAspectRatio', 'none');
	const path = document.createElementNS(SVG_NS, 'path');
	svg.appendChild(path);
	el.appendChild(svg);

	return {
		update(points) {
			const bounds = boundsOf(points);
			el.style.transform = `translate(${bounds.x}px, ${bounds.y}px)`;
			el.style.width = `${bounds.width}px`;
			el.style.height = `${bounds.height}px`;
			svg.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
			path.setAttribute(
				'd',
				points
					.map((point, index) => {
						const x = round(point.x - bounds.x);
						const y = round(point.y - bounds.y);
						return `${index === 0 ? 'M' : 'L'}${x} ${y}`;
					})
					.join(' '),
			);
		},
		remove() {
			el.remove();
		},
	};
}

function boundsOf(points: Position[]): { x: number; y: number; width: number; height: number } {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const point of points) {
		minX = Math.min(minX, point.x);
		minY = Math.min(minY, point.y);
		maxX = Math.max(maxX, point.x);
		maxY = Math.max(maxY, point.y);
	}
	return {
		x: Math.floor(minX),
		y: Math.floor(minY),
		width: Math.max(1, Math.ceil(maxX) - Math.floor(minX)),
		height: Math.max(1, Math.ceil(maxY) - Math.floor(minY)),
	};
}

function round(value: number): number {
	return Math.round(value * 10) / 10;
}
