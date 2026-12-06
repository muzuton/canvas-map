import type { CanvasNode } from '../../canvas/types';
import { getNodeData } from '../../canvas/canvas-utils';
import { MAPSIDIAN_KEY } from '../node-meta';
import { isStrokeData, strokePath } from './stroke-data';

export const STROKE_CLASS = 'mapsidian-stroke';
const SVG_CLASS = 'mapsidian-stroke-svg';
const PATH_CLASS = 'mapsidian-stroke-path';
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
			nodeEl.removeClass(STROKE_CLASS);
			box?.querySelector(`svg.${SVG_CLASS}`)?.remove();
		}
		return;
	}

	nodeEl.addClass(STROKE_CLASS);
	if (!box) return;

	let svg = box.querySelector<SVGSVGElement>(`svg.${SVG_CLASS}`);
	if (!svg) {
		svg = document.createElementNS(SVG_NS, 'svg');
		svg.classList.add(SVG_CLASS);
		svg.setAttribute('preserveAspectRatio', 'none');
		const path = document.createElementNS(SVG_NS, 'path');
		path.classList.add(PATH_CLASS);
		svg.appendChild(path);
		box.appendChild(svg);
	}

	const meta = data[MAPSIDIAN_KEY];
	const path = svg.querySelector('path');
	if (!path) return;

	const key = `${meta.points.length}|${meta.width}|${meta.w}x${meta.h}`;
	if (svg.dataset.key === key) return;
	svg.dataset.key = key;
	svg.setAttribute('viewBox', `0 0 ${meta.w} ${meta.h}`);
	svg.style.setProperty('--mapsidian-stroke-width', `${meta.width}`);
	path.setAttribute('d', strokePath(meta.points));
}
