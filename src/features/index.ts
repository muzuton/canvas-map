import type { CanvasFeature } from './feature';
import { PointsFeature } from './points/points-feature';
import { StrokesFeature } from './strokes/strokes-feature';

/** Every MapSidian feature. Add new ones here. */
export function createFeatures(): CanvasFeature[] {
	return [new PointsFeature(), new StrokesFeature()];
}
