import { App, PluginSettingTab, Setting } from 'obsidian';
import type MapSidianPlugin from './main';

export interface MapSidianSettings {
	/** Diameter of new points, in canvas pixels. */
	pointSize: number;
	/** Colour of new points: '' for the theme accent, '1'–'6' for a canvas colour, or '#rrggbb'. */
	pointColor: string;
}

export const DEFAULT_SETTINGS: MapSidianSettings = {
	pointSize: 16,
	pointColor: '',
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
			.setName('Point size')
			.setDesc('Diameter of new points, in canvas pixels.')
			.addSlider((slider) =>
				slider
					.setLimits(6, 64, 2)
					.setValue(this.plugin.settings.pointSize)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.pointSize = value;
						await this.plugin.saveSettings();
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
	}
}
