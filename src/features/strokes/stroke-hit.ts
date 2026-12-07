import type { Position } from '../../canvas/types';
import { MAPSIDIAN_KEY } from '../node-meta';
import type { StrokeNodeData } from './stroke-data';

/**
 * Extra room around a border's line that still counts as the line, in canvas
 * pixels. The line itself is only a few pixels wide, so a wider invisible copy
 * is drawn for the mouse (see `.mapsidian-stroke-hit`), and the same offset is
 * used to decide whether a selection gesture really touched the line. Keep the
 * two in step through `strokeHitDistance`: if the click area were wider than
 * the selection test, a border would be selected and dropped again in the same
 * click, which feels like having to press exactly on the line.
 */
export const STROKE_HIT_PAD = 12;

/** A rectangle in canvas coordinates: a click has no size. */
export interface Area {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** How far from the centreline a click still counts, in canvas pixels. */
export function strokeHitDistance(data: StrokeNodeData): number {
	return STROKE_HIT_PAD + data[MAPSIDIAN_KEY].width / 2;
}

/** The border's points in canvas coordinates, scaled like the drawing is. */
export function strokeCanvasPoints(data: StrokeNodeData): Position[] {
	const meta = data[MAPSIDIAN_KEY];
	const scaleX = meta.w > 0 ? data.width / meta.w : 1;
	const scaleY = meta.h > 0 ? data.height / meta.h : 1;
	return meta.points.map(([x, y]) => ({ x: data.x + x * scaleX, y: data.y + y * scaleY }));
}

/**
 * True when the border's line comes within `pad` of `area` — a click, or the
 * box a selection was dragged over. A border's node box covers everything
 * inside its outline, so this is what tells a border that was really pointed
 * at from one that was only inside the drag.
 */
export function strokeTouchesArea(data: StrokeNodeData, area: Area, pad: number): boolean {
	const left = area.x - pad;
	const top = area.y - pad;
	const right = area.x + area.width + pad;
	const bottom = area.y + area.height + pad;

	const points = strokeCanvasPoints(data);
	const first = points[0];
	if (!first) return false;
	if (isInside(first, left, top, right, bottom)) return true;

	for (let index = 1; index < points.length; index++) {
		const point = points[index];
		const previous = points[index - 1];
		if (!point || !previous) continue;
		if (isInside(point, left, top, right, bottom)) return true;
		if (segmentCrossesRect(previous, point, left, top, right, bottom)) return true;
	}
	return false;
}

function isInside(
	point: Position,
	left: number,
	top: number,
	right: number,
	bottom: number,
): boolean {
	return point.x >= left && point.x <= right && point.y >= top && point.y <= bottom;
}

/** Liang–Barsky test: does the segment between `a` and `b` cross the rectangle? */
function segmentCrossesRect(
	a: Position,
	b: Position,
	left: number,
	top: number,
	right: number,
	bottom: number,
): boolean {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const edges: [number, number][] = [
		[-dx, a.x - left],
		[dx, right - a.x],
		[-dy, a.y - top],
		[dy, bottom - a.y],
	];
	let enter = 0;
	let leave = 1;
	for (const [direction, distance] of edges) {
		if (direction === 0) {
			if (distance < 0) return false;
			continue;
		}
		const crossing = distance / direction;
		if (direction < 0) {
			if (crossing > leave) return false;
			if (crossing > enter) enter = crossing;
		} else {
			if (crossing < enter) return false;
			if (crossing < leave) leave = crossing;
		}
	}
	return true;
}
