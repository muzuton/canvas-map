import { Notice, setIcon, setTooltip } from 'obsidian';
import type MapSidianPlugin from '../main';
import type { CanvasFeature } from '../features/feature';
import type { Canvas } from '../canvas/types';
import { getActiveCanvas } from '../canvas/canvas-utils';
import { GridHint } from '../canvas/grid-hint';
import type { CanvasTool } from './tool';

export const ACTIVE_CLASS = 'mapsidian-tool-active';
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
	private hints = new Map<Canvas, GridHint>();
	/** Grid shown for a drag rather than a tool, per canvas. */
	private dragHints = new Map<Canvas, number>();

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

	/**
	 * Shows the grid hint around the pointer while something is dragged (a dot
	 * snapping to the point grid), with no tool switched on. `evt` is the press
	 * that started the drag, so the hint is there before the first move.
	 */
	showGridHint(canvas: Canvas, spacing: number, evt?: PointerEvent): void {
		const hint = this.hints.get(canvas);
		if (!hint || spacing <= 0) return;
		this.dragHints.set(canvas, spacing);
		hint.setSpacing(spacing);
		if (evt) hint.placeAt(evt);
	}

	/** Gives the hint back to the active tool; the drag has ended. */
	hideGridHint(canvas: Canvas): void {
		if (!this.dragHints.delete(canvas)) return;
		this.hints.get(canvas)?.setSpacing(this.active?.gridSpacing?.() ?? 0);
	}

	toggle(tool: CanvasTool): void {
		if (this.isActive(tool)) this.deactivate();
		else this.activate(tool);
	}

	activate(tool: CanvasTool): void {
		if (this.active === tool) return;
		this.deactivate(true);
		// A tool that blocks selection starts on a clean canvas, so nothing stays
		// selected (and editable) while it is on.
		if (tool.blocksSelection) this.clearSelection();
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
		// The grid under the pointer, shown while a grid tool is active.
		const hint = new GridHint(canvas);
		this.hints.set(canvas, hint);

		const onPointerDown = (evt: PointerEvent) => {
			const tool = this.active;
			if (!tool || evt.button !== 0 || canvas.readonly) return;
			const target = evt.target as HTMLElement | null;
			if (!target) return;

			// A drawing tool works on the canvas, not on what is already on it:
			// a press on a card, border or arrow must not select or move it.
			// Swallowing the press here, before Canvas sees it, keeps the tool's
			// clicks free of accidents. Canvas controls and menus are left alone.
			if (!isEmptyCanvasSpace(target)) {
				if (tool.blocksSelection && isCanvasElement(target)) {
					evt.preventDefault();
					evt.stopImmediatePropagation();
				}
				return;
			}

			if (!tool.onEmptySpacePointerDown) return;
			if (tool.onEmptySpacePointerDown(canvas, evt)) {
				evt.preventDefault();
				evt.stopPropagation();
			}
		};
		wrapperEl.addEventListener('pointerdown', onPointerDown, { capture: true });

		// Canvas's own pointer listeners sit on the wrapper and were added before
		// ours, so swallowing the press there is too late: a press on a wall, a
		// dot or a card has already selected it. Take such a press on the window,
		// where the capture phase runs first, and let the tool start from it — a
		// wall can be drawn on from the end of another wall without selecting it.
		const win = wrapperEl.ownerDocument.defaultView ?? window;
		const onNodePointerDown = (evt: PointerEvent) => {
			const tool = this.active;
			if (!tool?.blocksSelection || evt.button !== 0 || canvas.readonly) return;
			const target = evt.target as HTMLElement | null;
			if (!target || !wrapperEl.contains(target) || !isCanvasElement(target)) return;
			evt.preventDefault();
			evt.stopPropagation();
			evt.stopImmediatePropagation();
			if (tool.startsOnNodes) tool.onEmptySpacePointerDown?.(canvas, evt);
		};
		win.addEventListener('pointerdown', onNodePointerDown, true);

		// Escape hatch: if something still gets selected (a gesture Canvas saw
		// first, or a keyboard shortcut), switch the tool off, so a drawing mode
		// and a selection are never on at the same time.
		const selectionObserver = new MutationObserver(() => {
			if (!this.active?.blocksSelection) return;
			if (!canvas.selection?.size) return;
			this.deactivate();
		});
		selectionObserver.observe(wrapperEl, {
			attributes: true,
			attributeFilter: ['class'],
			subtree: true,
		});

		for (const tool of this.tools) this.addButton(canvas, tool);
		this.renderCanvas(canvas);

		return () => {
			wrapperEl.removeEventListener('pointerdown', onPointerDown, { capture: true });
			win.removeEventListener('pointerdown', onNodePointerDown, true);
			selectionObserver.disconnect();
			wrapperEl.removeClass(ACTIVE_CLASS);
			for (const tool of this.tools) wrapperEl.removeClass(toolClass(tool));
			canvas.cardMenuEl?.querySelectorAll(`.${BUTTON_CLASS}`).forEach((el) => el.remove());
			hint.dispose();
			this.hints.delete(canvas);
			this.dragHints.delete(canvas);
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

	/** Deselects everything on every open canvas. */
	private clearSelection(): void {
		for (const canvas of this.canvases) {
			if (!canvas.selection?.size) continue;
			if (typeof canvas.deselectAll === 'function') {
				canvas.deselectAll();
				continue;
			}
			canvas.selection.clear();
			for (const node of canvas.nodes.values()) {
				node.nodeEl?.removeClass('is-selected', 'is-focused');
			}
		}
	}

	private render(): void {
		for (const canvas of this.canvases) this.renderCanvas(canvas);
	}

	private renderCanvas(canvas: Canvas): void {
		canvas.wrapperEl.toggleClass(ACTIVE_CLASS, !!this.active);
		// A drag can borrow the hint; otherwise only grid tools show it, and the
		// rest get 0, which hides it.
		const spacing = this.dragHints.get(canvas) ?? this.active?.gridSpacing?.() ?? 0;
		this.hints.get(canvas)?.setSpacing(spacing);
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

/** True when the pointer is on something a click would select or drag. */
function isCanvasElement(target: HTMLElement): boolean {
	return !!target.closest(
		'.canvas-node, .canvas-node-interaction-layer, .canvas-edges path, .canvas-path-label-wrapper, .canvas-edge',
	);
}

/** True when the pointer is on the canvas background, not on a node or control. */
function isEmptyCanvasSpace(target: HTMLElement): boolean {
	return !target.closest(
		'.canvas-node, .canvas-node-interaction-layer, .canvas-edges path, .canvas-path-label-wrapper, .canvas-controls, .canvas-card-menu, .canvas-menu-container, .menu, input, textarea, button',
	);
}
