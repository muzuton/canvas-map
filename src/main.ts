import { Plugin } from 'obsidian';
import { CanvasManager } from './canvas/canvas-manager';
import type { CanvasFeature } from './features/feature';
import { createFeatures } from './features';
import { DEFAULT_SETTINGS, MapSidianSettings, MapSidianSettingTab } from './settings';

export default class MapSidianPlugin extends Plugin {
	settings!: MapSidianSettings;
	canvasManager!: CanvasManager;
	private features: CanvasFeature[] = [];

	async onload() {
		await this.loadSettings();

		this.features = createFeatures();
		for (const feature of this.features) feature.onload?.(this);

		this.canvasManager = new CanvasManager(this, this.features);
		this.canvasManager.load();

		this.addSettingTab(new MapSidianSettingTab(this.app, this));
	}

	onunload() {
		this.canvasManager?.unload();
		for (const feature of this.features) feature.onunload?.();
	}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<MapSidianSettings>,
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
