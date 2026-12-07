import type { Canvas, Position } from '../../canvas/types';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface StrokeDraft {
	update(points: Position[]): void;
	remove(): void;
}

/**
 * The line shown while dragging, in canvas coordinates so it pans and zooms
 * with the map. Shared by the freehand and the grid border tools.
 */
export function createStrokeDraft(canvas: Canvas, width: number): StrokeDraft {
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

export function boundsOf(points: Position[]): {
	x: number;
	y: number;
	width: number;
	height: number;
} {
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
