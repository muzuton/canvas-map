import type { Canvas, CanvasNode, Position } from '../../canvas/types';
import { getNodeData } from '../../canvas/canvas-utils';
import { MAPSIDIAN_KEY } from '../node-meta';
import { isGridStrokeData, type StrokeNodeData } from './stroke-data';

/** A wall's centreline in canvas coordinates. */
export interface WallSegment {
	a: Position;
	b: Position;
}

/** Coordinates this close count as the same grid line, in canvas pixels. */
const EPSILON = 0.5;

/** A grid wall's centreline, scaled the way the drawing is. */
export function wallSegment(data: StrokeNodeData): WallSegment | null {
	const meta = data[MAPSIDIAN_KEY];
	const first = meta.points[0];
	const last = meta.points[meta.points.length - 1];
	if (!first || !last) return null;
	const scaleX = meta.w > 0 ? data.width / meta.w : 1;
	const scaleY = meta.h > 0 ? data.height / meta.h : 1;
	return {
		a: { x: data.x + first[0] * scaleX, y: data.y + first[1] * scaleY },
		b: { x: data.x + last[0] * scaleX, y: data.y + last[1] * scaleY },
	};
}

export function wallLength(segment: WallSegment): number {
	return Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
}

/** True when two walls lie on the same grid line and share part of it. */
export function wallsOverlap(one: WallSegment, other: WallSegment): boolean {
	const oneHorizontal = Math.abs(one.a.y - one.b.y) < EPSILON;
	const otherHorizontal = Math.abs(other.a.y - other.b.y) < EPSILON;
	if (oneHorizontal !== otherHorizontal) return false;
	if (oneHorizontal) {
		if (Math.abs(one.a.y - other.a.y) > EPSILON) return false;
		return sharesLength(one.a.x, one.b.x, other.a.x, other.b.x);
	}
	if (Math.abs(one.a.x - other.a.x) > EPSILON) return false;
	return sharesLength(one.a.y, one.b.y, other.a.y, other.b.y);
}

function sharesLength(a1: number, a2: number, b1: number, b2: number): boolean {
	const start = Math.max(Math.min(a1, a2), Math.min(b1, b2));
	const end = Math.min(Math.max(a1, a2), Math.max(b1, b2));
	return end - start > EPSILON;
}

/**
 * Deletes grid walls that lie on top of each other, keeping the longer one:
 * two walls must never cover the same stretch of grid line, and when a new
 * wall is drawn over an old (shorter) one, the old one goes.
 *
 * `nodes` are the walls that were just drawn or dragged; only overlaps that
 * involve one of them are resolved, so untouched parts of the map stay as they
 * were loaded.
 */
export function removeOverlappingWalls(canvas: Canvas, nodes: CanvasNode[]): void {
	const remove = canvas.removeNode?.bind(canvas);
	if (!remove) return;
	const walls = [...canvas.nodes.values()].filter((node) =>
		isGridStrokeData(getNodeData(node)),
	);
	let removed = false;

	for (const node of nodes) {
		if (!canvas.nodes.has(node.id)) continue;
		const data = getNodeData(node);
		if (!isGridStrokeData(data)) continue;
		const segment = wallSegment(data);
		if (!segment) continue;

		for (const other of walls) {
			if (other === node || !canvas.nodes.has(other.id)) continue;
			const otherData = getNodeData(other);
			if (!isGridStrokeData(otherData)) continue;
			const otherSegment = wallSegment(otherData);
			if (!otherSegment || !wallsOverlap(segment, otherSegment)) continue;
			// The longer wall stays; on a tie the wall already on the canvas does.
			if (wallLength(segment) <= wallLength(otherSegment) + EPSILON) {
				remove(node);
				removed = true;
				break;
			}
			remove(other);
			removed = true;
		}
	}

	if (removed) canvas.requestSave();
}
