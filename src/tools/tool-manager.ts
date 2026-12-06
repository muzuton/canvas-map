import { Notice, setIcon, setTooltip } from 'obsidian';
import type MapSidianPlugin from '../main';
import type { CanvasFeature } from '../features/feature';
import type { Canvas } from '../canvas/types';
import { getActiveCanvas } from '../canvas/canvas-utils';
import type { CanvasTool } from './tool';

const ACTIVE_CLASS = 'mapsidian-tool-active';
const BUTTON_CLASS = 'mapsidian-tool-button';

/**
 * Owns all canvas tools: toolbar buttons, "Toggle …" commands, routing clicks
 * on empty canvas space to the active tool, and Escape to switch it off.
 */
export class ToolManager implements CanvasFeature {
	readonly id = 'tools';

	private plugin!: MapSidianPlugin;
	private tools: CanvasTool[] = [];
	private active: CanvasTool | null = null;
	private canvases = new Set<Canvas>();

	onload(plugin: MapSidianPlugin): void {
		this.plugin = plugin;

		// Capture phase on the window, so Escape works wherever focus is and
		// even if Canvas or Obsidian handle the key themselves.
		plugin.registerDomEvent(
			window,
			'keydown',
			(evt) => {
				if (evt.key !== 'Escape' || !this.active) return;
				// Let Escape close an open dialog or menu first.
				const doc = (evt.target as Node | null)?.ownerDocument ?? activeDocument;
				if (doc.querySelector('.modal-container, .menu, .suggestion-container')) return;
				this.deactivate();
			},
			{ capture: true },
		);
	}

	onunload(): void {
		this.deactivate(true);
	}

	/** Registers a tool and its "Toggle <name>" command. Call from a feature's onload. */
	register(tool: CanvasTool): void {
		this.tools.push(tool);
		this.plugin.addCommand({
			id: `toggle-tool-${tool.id}`,
			name: `Toggle tool: ${tool.name.toLowerCase()}`,
			icon: tool.icon,
			checkCallback: (checking) => {
				if (!this.isActive(tool) && !getActiveCanvas(this.plugin.app)) return false;
				if (!checking) this.toggle(tool);
				return true;
			},
		});
		for (const canvas of this.canvases) this.addButton(canvas, tool);
	}

	isActive(tool: CanvasTool): boolean {
		return this.active === tool;
	}

	toggle(tool: CanvasTool): void {
		if (this.isActive(tool)) this.deactivate();
		else this.activate(tool);
	}

	activate(tool: CanvasTool): void {
		if (this.active === tool) return;
		this.deactivate(true);
		this.active = tool;
		tool.onActivate?.();
		this.render();
		new Notice(`${tool.name}: on. Press Escape to stop.`);
	}

	deactivate(silent = false): void {
		const tool = this.active;
		if (!tool) return;
		this.active = null;
		tool.onDeactivate?.();
		this.render();
		if (!silent) new Notice(`${tool.name}: off.`);
	}

	attachCanvas(canvas: Canvas): () => void {
		this.canvases.add(canvas);
		const { wrapperEl } = canvas;

		const onPointerDown = (evt: PointerEvent) => {
			const tool = this.active;
			if (!tool?.onEmptySpacePointerDown || evt.button !== 0 || canvas.readonly) return;
			const target = evt.target as HTMLElement | null;
			if (!target || !isEmptyCanvasSpace(target)) return;
			if (tool.onEmptySpacePointerDown(canvas, evt)) {
				evt.preventDefault();
				evt.stopPropagation();
			}
		};
		wrapperEl.addEventListener('pointerdown', onPointerDown, { capture: true });

		for (const tool of this.tools) this.addButton(canvas, tool);
		this.renderCanvas(canvas);

		return () => {
			wrapperEl.removeEventListener('pointerdown', onPointerDown, { capture: true });
			wrapperEl.removeClass(ACTIVE_CLASS);
			for (const tool of this.tools) wrapperEl.removeClass(toolClass(tool));
			canvas.cardMenuEl?.querySelectorAll(`.${BUTTON_CLASS}`).forEach((el) => el.remove());
			this.canvases.delete(canvas);
		};
	}

	private addButton(canvas: Canvas, tool: CanvasTool): void {
		const menu = canvas.cardMenuEl;
		if (!menu) return;
		const button = menu.createDiv({ cls: ['canvas-card-menu-button', BUTTON_CLASS] });
		button.dataset.mapsidianTool = tool.id;
		setIcon(button, tool.icon);
		setTooltip(button, tool.name, { placement: 'top' });
		button.addEventListener('click', () => this.toggle(tool));
		button.toggleClass('is-active', this.isActive(tool));
	}

	private render(): void {
		for (const canvas of this.canvases) this.renderCanvas(canvas);
	}

	private renderCanvas(canvas: Canvas): void {
		canvas.wrapperEl.toggleClass(ACTIVE_CLASS, !!this.active);
		for (const tool of this.tools) {
			canvas.wrapperEl.toggleClass(toolClass(tool), this.isActive(tool));
		}
		canvas.cardMenuEl?.querySelectorAll<HTMLElement>(`.${BUTTON_CLASS}`).forEach((el) => {
			el.toggleClass('is-active', el.dataset.mapsidianTool === this.active?.id);
		});
	}
}

function toolClass(tool: CanvasTool): string {
	return `mapsidian-tool-${tool.id}`;
}

/** True when the pointer is on the canvas background, not on a node or control. */
function isEmptyCanvasSpace(target: HTMLElement): boolean {
	return !target.closest(
		'.canvas-node, .canvas-node-interaction-layer, .canvas-edges path, .canvas-path-label-wrapper, .canvas-controls, .canvas-card-menu, .canvas-menu-container, .menu, input, textarea, button',
	);
}
