import type { CanvasNode } from '../../canvas/types';
import { getNodeData } from '../../canvas/canvas-utils';
import { MAPSIDIAN_KEY } from '../node-meta';
import { applyNodeColor } from '../node-color';
import { POINT_CLASS } from '../points/point-renderer';
import { isGridStrokeData, isStrokeData, strokePath } from './stroke-data';
import { STROKE_HIT_PAD } from './stroke-hit';

export const STROKE_CLASS = 'mapsidian-stroke';
export const GRID_STROKE_CLASS = 'mapsidian-grid-stroke';
/** Marks the hover overlay while it is over any border, so its handles are hidden. */
export const STROKE_TARGET_CLASS = 'mapsidian-target-is-stroke';
const SVG_CLASS = 'mapsidian-stroke-svg';
const PATH_CLASS = 'mapsidian-stroke-path';
const HIT_CLASS = 'mapsidian-stroke-hit';
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Draws a border node as a line inside the node's box.
 *
 * Core Canvas still owns the node: we only add a class to `nodeEl` and one SVG
 * inside the node's box. `styles.css` hides the card and makes only the line
 * itself clickable, so the area inside a border does not block the canvas.
 * Idempotent; safe to call as often as needed.
 */
export function renderStroke(node: CanvasNode): void {
	const { nodeEl } = node;
	if (!nodeEl) return;
	const box = node.containerEl ?? nodeEl.querySelector<HTMLElement>('.canvas-node-container');
	const data = getNodeData(node);

	if (!isStrokeData(data)) {
		if (nodeEl.hasClass(STROKE_CLASS)) {
			nodeEl.removeClass(STROKE_CLASS, GRID_STROKE_CLASS);
			box?.querySelector(`svg.${SVG_CLASS}`)?.remove();
		}
		return;
	}

	nodeEl.addClass(STROKE_CLASS);
	// Canvas colours a card itself; the line has to paint its own.
	applyNodeColor(nodeEl, data);
	// Walls stay behind the dots: a point on a wall must stay visible and
	// clickable, and Canvas stacks nodes in DOM order. The canvas manager
	// reorders all walls in one go after each pass (keepWallsBehindPoints).
	nodeEl.toggleClass(GRID_STROKE_CLASS, isGridStrokeData(data));
	if (!box) return;

	let svg = box.querySelector<SVGSVGElement>(`svg.${SVG_CLASS}`);
	if (!svg) {
		svg = document.createElementNS(SVG_NS, 'svg');
		svg.classList.add(SVG_CLASS);
		svg.setAttribute('preserveAspectRatio', 'none');
		box.appendChild(svg);
	}

	// A wider, invisible copy of the line goes first: the line itself is a few
	// pixels wide, so this copy is what makes a border easy to click. Added
	// separately, so a line drawn before this copy existed gets one too.
	const hit = ensurePath(svg, HIT_CLASS, true);
	const path = ensurePath(svg, PATH_CLASS, false);

	const meta = data[MAPSIDIAN_KEY];

	const key = `${meta.points.length}|${meta.width}|${meta.w}x${meta.h}|${meta.grid ? 'g' : ''}`;
	if (svg.dataset.key === key) return;
	svg.dataset.key = key;
	svg.setAttribute('viewBox', `0 0 ${meta.w} ${meta.h}`);
	svg.style.setProperty('--mapsidian-stroke-width', `${meta.width}`);
	svg.style.setProperty('--mapsidian-stroke-hit-width', `${meta.width + STROKE_HIT_PAD * 2}`);
	const line = strokePath(meta.points);
	path.setAttribute('d', line);
	hit.setAttribute('d', line);
}

/**
 * The path of this class inside the SVG, created if it is missing. A new path
 * is put first (the hit copy) or last (the line), and the cached drawing key
 * is dropped so the paths are filled in below.
 */
function ensurePath(svg: SVGSVGElement, className: string, first: boolean): SVGPathElement {
	const existing = svg.querySelector<SVGPathElement>(`path.${className}`);
	if (existing) return existing;
	const path = document.createElementNS(SVG_NS, 'path');
	path.classList.add(className);
	if (first) svg.insertBefore(path, svg.firstChild);
	else svg.appendChild(path);
	delete svg.dataset.key;
	return path;
}

/**
 * Moves every wall element that is painted after a dot to just before the
 * first dot, so no dot is ever under a wall. One scan of the canvas's node
 * elements, whatever the number of walls, and the DOM is only touched where a
 * wall really is in front of a dot.
 */
export function keepWallsBehindPoints(container: HTMLElement): void {
	let firstPoint: Element | null = null;
	const misplaced: Element[] = [];
	for (const child of Array.from(container.children)) {
		const classes = child.classList;
		if (!classes.contains('canvas-node')) continue;
		if (!firstPoint) {
			if (classes.contains(POINT_CLASS)) firstPoint = child;
		} else if (classes.contains(GRID_STROKE_CLASS)) {
			misplaced.push(child);
		}
	}
	if (!firstPoint) return;
	for (const wall of misplaced) container.insertBefore(wall, firstPoint);
}
