import { App, PluginSettingTab, Setting } from 'obsidian';
import type MapSidianPlugin from './main';

export interface MapSidianSettings {
	/** Spacing of the point grid in canvas pixels, or 'off' for free placement. */
	pointGrid: '20' | '40' | 'off';
	/** Invisible click margin around a point's dot, in pixels. */
	pointHitPad: number;
	/** Colour of new points: '' for the theme accent, '1'–'6' for a canvas colour, or '#rrggbb'. */
	pointColor: string;
	/** Thickness of new borders, in canvas pixels. */
	strokeWidth: number;
	/** Thickness of new grid borders (walls), in canvas pixels. */
	gridBorderWidth: number;
	/** Colour of new borders: '' for the theme accent, '1'–'6' for a canvas colour, or '#rrggbb'. */
	strokeColor: string;
	/** How a press on a wall selects it: only that part, or the whole touching wall with its dots. */
	wallSelection: 'parts' | 'connected';
}

export const DEFAULT_SETTINGS: MapSidianSettings = {
	pointGrid: '40',
	pointHitPad: 10,
	pointColor: '',
	strokeWidth: 3,
	gridBorderWidth: 10,
	strokeColor: '',
	wallSelection: 'parts',
};

const COLOR_OPTIONS: Record<string, string> = {
	'': 'Accent color',
	'1': 'Red',
	'2': 'Orange',
	'3': 'Yellow',
	'4': 'Green',
	'5': 'Cyan',
	'6': 'Purple',
};

export class MapSidianSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: MapSidianPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName('Points').setHeading();

		new Setting(containerEl)
			.setName('Point grid')
			.setDesc('Points snap to this grid when you add or drag them. Off places them wherever you drop them.')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions({ '40': '40 px', '20': '20 px', off: 'Off' })
					.setValue(this.plugin.settings.pointGrid)
					.onChange(async (value) => {
						this.plugin.settings.pointGrid = value as MapSidianSettings['pointGrid'];
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Click area')
			.setDesc('Invisible margin around a dot that still counts as a click on it, in pixels.')
			.addSlider((slider) =>
				slider
					.setLimits(0, 30, 1)
					.setValue(this.plugin.settings.pointHitPad)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.pointHitPad = value;
						await this.plugin.saveSettings();
						this.plugin.applyStyleSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Point color')
			.setDesc('Color of new points. You can change a point later with the canvas color picker.')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions(COLOR_OPTIONS)
					.setValue(this.plugin.settings.pointColor)
					.onChange(async (value) => {
						this.plugin.settings.pointColor = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl).setName('Borders').setHeading();

		new Setting(containerEl)
			.setName('Border thickness')
			.setDesc('Thickness of new borders, in canvas pixels.')
			.addSlider((slider) =>
				slider
					.setLimits(1, 12, 1)
					.setValue(this.plugin.settings.strokeWidth)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.strokeWidth = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Grid border thickness')
			.setDesc('Thickness of the walls drawn with the grid border tool, in canvas pixels.')
			.addSlider((slider) =>
				slider
					.setLimits(2, 24, 1)
					.setValue(this.plugin.settings.gridBorderWidth)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.gridBorderWidth = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Border color')
			.setDesc('Color of new borders. You can change a border later with the canvas color picker.')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions(COLOR_OPTIONS)
					.setValue(this.plugin.settings.strokeColor)
					.onChange(async (value) => {
						this.plugin.settings.strokeColor = value;
						await this.plugin.saveSettings();
					}),
			);
	}
}
