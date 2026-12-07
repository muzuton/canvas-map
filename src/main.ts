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
		this.applyStyleSettings();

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
		document.body.style.removeProperty('--mapsidian-point-hit-pad');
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

	/** Pushes settings that styles.css reads as CSS variables. */
	applyStyleSettings(): void {
		document.body.style.setProperty(
			'--mapsidian-point-hit-pad',
			`${this.settings.pointHitPad}px`,
		);
	}
}
