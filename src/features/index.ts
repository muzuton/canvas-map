import type { CanvasFeature } from './feature';
import { PointsFeature } from './points/points-feature';

/** Every MapSidian feature. Add new ones here. */
export function createFeatures(): CanvasFeature[] {
	return [new PointsFeature()];
}
