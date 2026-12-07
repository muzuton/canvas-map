import type { Position } from '../../canvas/types';

/** One straight run of a grid border: a wall between two grid points. */
export interface GridRun {
	start: Position;
	end: Position;
}

/**
 * Extends a grid-snapped polyline toward `target`, in place, the way a snake
 * moves: the tip travels along the current axis and only turns 90° when the
 * target leaves that line. Moving back over the current run shortens it (and
 * drops the turns it passed), so the trail always ends at the pointer.
 *
 * All points are expected to sit on the grid already; the result only ever has
 * horizontal and vertical legs.
 */
export function tracePath(path: Position[], target: Position): void {
	const tip = path[path.length - 1];
	if (!tip) {
		path.push({ x: target.x, y: target.y });
		return;
	}

	if (path.length === 1) {
		const dx = Math.abs(target.x - tip.x);
		const dy = Math.abs(target.y - tip.y);
		if (dx === 0 && dy === 0) return;
		// First move: a right angle toward the pointer, along the longer side.
		const corner = dx >= dy ? { x: target.x, y: tip.y } : { x: tip.x, y: target.y };
		path.push(corner);
		if (corner.x !== target.x || corner.y !== target.y) {
			path.push({ x: target.x, y: target.y });
		}
		return;
	}

	const prev = path[path.length - 2];
	if (!prev) return;
	const horizontal = tip.y === prev.y;

	if (horizontal) {
		if (target.y === tip.y) {
			// Same row: the run grows or shrinks with the pointer.
			tip.x = target.x;
			if (path.length > 2 && tip.x === prev.x) path.pop();
			return;
		}
		// Turn: finish the run at the target's column, then head for its row.
		tip.x = target.x;
		if (tip.x === prev.x) path.pop();
		path.push({ x: target.x, y: target.y });
		return;
	}

	if (target.x === tip.x) {
		tip.y = target.y;
		if (path.length > 2 && tip.y === prev.y) path.pop();
		return;
	}
	tip.y = target.y;
	if (tip.y === prev.y) path.pop();
	path.push({ x: target.x, y: target.y });
}

/**
 * Extends a grid-snapped polyline along one straight line, without turning:
 * the tip only slides along the axis of the last run, so the wall keeps going
 * the way it was going until the modifier is released and `tracePath` takes
 * over again. The line never folds back past the previous corner.
 *
 * With only the start point down, the axis comes from the pointer (the longer
 * side), like the first move of `tracePath`, but as one leg, not an elbow.
 */
export function traceStraight(path: Position[], target: Position): void {
	const tip = path[path.length - 1];
	if (!tip) {
		path.push({ x: target.x, y: target.y });
		return;
	}

	if (path.length === 1) {
		const dx = target.x - tip.x;
		const dy = target.y - tip.y;
		if (dx === 0 && dy === 0) return;
		path.push(Math.abs(dx) >= Math.abs(dy) ? { x: target.x, y: tip.y } : { x: tip.x, y: target.y });
		return;
	}

	const prev = path[path.length - 2];
	if (!prev) return;

	if (tip.y === prev.y) {
		const sign = Math.sign(tip.x - prev.x) || Math.sign(target.x - prev.x);
		tip.x = sign < 0 ? Math.min(target.x, prev.x) : Math.max(target.x, prev.x);
		return;
	}

	const sign = Math.sign(tip.y - prev.y) || Math.sign(target.y - prev.y);
	tip.y = sign < 0 ? Math.min(target.y, prev.y) : Math.max(target.y, prev.y);
}

/**
 * Splits a traced polyline into straight runs. Each run becomes its own node,
 * so the selectable box of a long border stays a thin bar instead of covering
 * the whole area the border encloses. Zero-length points are dropped.
 */
export function gridRuns(path: Position[]): GridRun[] {
	const runs: GridRun[] = [];
	for (let i = 1; i < path.length; i++) {
		const start = path[i - 1];
		const end = path[i];
		if (!start || !end) continue;
		if (start.x === end.x && start.y === end.y) continue;
		// A diagonal cannot be drawn on the grid; skip it rather than guess.
		if (start.x !== end.x && start.y !== end.y) continue;

		const last = runs[runs.length - 1];
		if (last && canExtend(last, start, end)) {
			last.end = { x: end.x, y: end.y };
		} else {
			runs.push({ start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } });
		}
	}
	return runs;
}

/**
 * Splits runs into wall parts, one grid step each: a wall is always a chain of
 * small parts from one grid point to the next, never one long line. Every part
 * can be selected, moved and deleted on its own, and a selection mode can find
 * the parts of a wall again by the points they share.
 *
 * A run whose length is not a whole number of steps is still split into equal
 * parts, so a wall drawn on a different grid cannot leave a stray long piece.
 */
export function gridParts(runs: GridRun[], grid: number): GridRun[] {
	if (grid <= 0) return runs;
	const parts: GridRun[] = [];
	for (const run of runs) {
		const dx = run.end.x - run.start.x;
		const dy = run.end.y - run.start.y;
		const count = Math.max(1, Math.round(Math.hypot(dx, dy) / grid));
		const stepX = dx / count;
		const stepY = dy / count;
		for (let index = 0; index < count; index++) {
			parts.push({
				start: { x: run.start.x + stepX * index, y: run.start.y + stepY * index },
				end: {
					x: run.start.x + stepX * (index + 1),
					y: run.start.y + stepY * (index + 1),
				},
			});
		}
	}
	return parts;
}

/** True when `start → end` continues the last run on the same line, same way. */
function canExtend(last: GridRun, start: Position, end: Position): boolean {
	if (last.end.x !== start.x || last.end.y !== start.y) return false;
	const horizontal = last.start.y === last.end.y;
	if (horizontal !== (start.y === end.y)) return false;
	if (horizontal) {
		return Math.sign(last.end.x - last.start.x) === Math.sign(end.x - start.x);
	}
	return Math.sign(last.end.y - last.start.y) === Math.sign(end.y - start.y);
}
