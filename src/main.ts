import { Plugin } from 'obsidian';
import { CanvasManager } from './canvas/canvas-manager';
import type { CanvasFeature } from './features/feature';
import { createFeatures } from './features';
import { ToolManager } from './tools/tool-manager';
import { DEFAULT_SETTINGS, MapSidianSettings, MapSidianSettingTab } from './settings';

export default class MapSidianPlugin extends Plugin {
	settings!: MapSidianSettings;
	canvasManager!: CanvasManager;
	tools!: ToolManager;
	private features: CanvasFeature[] = [];

	async onload() {
		await this.loadSettings();

		this.tools = new ToolManager();
		// The tool manager goes first so features can register tools in onload.
		this.features = [this.tools, ...createFeatures()];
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
