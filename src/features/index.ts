import type { CanvasFeature } from './feature';
import { GridSnapFeature } from './grid-snap';
import { GridBordersFeature } from './strokes/grid-borders-feature';
import { WallSelectFeature } from './strokes/wall-select';
import { PointsFeature } from './points/points-feature';
import { StrokesFeature } from './strokes/strokes-feature';

/** Every MapSidian feature. Add new ones here. */
export function createFeatures(): CanvasFeature[] {
	return [
		new PointsFeature(),
		new StrokesFeature(),
		new GridBordersFeature(),
		new WallSelectFeature(),
		new GridSnapFeature(),
	];
}
