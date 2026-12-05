import { Notice, setIcon, setTooltip } from 'obsidian';
import type MapSidianPlugin from '../../main';
import type { CanvasFeature } from '../feature';
import type { Canvas, CanvasNode, Position } from '../../canvas/types';
import {
	addNodeToCanvas,
	getActiveCanvas,
	getNodeData,
	getViewportCenter,
} from '../../canvas/canvas-utils';
import { createPointData, isPointData } from './point-data';

const POINT_CLASS = 'mapsidian-point';
const PLACING_CLASS = 'mapsidian-is-placing-points';
const BUTTON_CLASS = 'mapsidian-point-button';

/**
 * Points: small round markers on the canvas.
 *
 * - Command "Add point at center of view".
 * - Point placement mode (command or toolbar button): click empty canvas
 *   space to drop a point there; press Escape to stop.
 * - Points are stored as tiny text nodes tagged `"mapsidian":{"type":"point"}`
 *   and drawn as dots by `styles.css`. Use the core colour picker to colour them.
 */
export class PointsFeature implements CanvasFeature {
	readonly id = 'points';

	private plugin!: MapSidianPlugin;
	private placing = false;
	private canvases = new Set<Canvas>();

	onload(plugin: MapSidianPlugin): void {
		this.plugin = plugin;

		plugin.addCommand({
			id: 'add-point-at-center',
			name: 'Add point at center of view',
			checkCallback: (checking) => {
				const canvas = getActiveCanvas(plugin.app);
				if (!canvas || canvas.readonly) return false;
				if (!checking) this.addPoint(canvas, getViewportCenter(canvas));
				return true;
			},
		});

		plugin.addCommand({
			id: 'toggle-point-placement',
			name: 'Toggle point placement mode',
			checkCallback: (checking) => {
				if (!getActiveCanvas(plugin.app) && !this.placing) return false;
				if (!checking) this.setPlacing(!this.placing);
				return true;
			},
		});

		plugin.registerDomEvent(activeDocument, 'keydown', (evt) => {
			if (this.placing && evt.key === 'Escape') this.setPlacing(false);
		});
	}

	onunload(): void {
		this.setPlacing(false, true);
	}

	attachCanvas(canvas: Canvas): () => void {
		this.canvases.add(canvas);
		const { wrapperEl } = canvas;

		// In placement mode, a click on empty canvas space drops a point.
		const onPointerDown = (evt: PointerEvent) => {
			if (!this.placing || evt.button !== 0 || canvas.readonly) return;
			const target = evt.target as HTMLElement | null;
			if (!target || !this.isEmptyCanvasSpace(target)) return;
			evt.preventDefault();
			evt.stopPropagation();
			this.addPoint(canvas, canvas.posFromEvt(evt));
		};
		wrapperEl.addEventListener('pointerdown', onPointerDown, { capture: true });
		wrapperEl.toggleClass(PLACING_CLASS, this.placing);

		const button = this.addToolbarButton(canvas);

		return () => {
			wrapperEl.removeEventListener('pointerdown', onPointerDown, { capture: true });
			wrapperEl.removeClass(PLACING_CLASS);
			button?.remove();
			for (const node of canvas.nodes.values()) node.nodeEl?.removeClass(POINT_CLASS);
			this.canvases.delete(canvas);
		};
	}

	decorateNode(node: CanvasNode): void {
		if (!node.nodeEl) return;
		const isPoint = isPointData(getNodeData(node));
		node.nodeEl.toggleClass(POINT_CLASS, isPoint);
	}

	addPoint(canvas: Canvas, center: Position): void {
		const { pointSize, pointColor } = this.plugin.settings;
		const node = addNodeToCanvas(canvas, createPointData(center, pointSize, pointColor));
		if (node) this.decorateNode(node);
	}

	private setPlacing(placing: boolean, silent = false): void {
		if (this.placing === placing) return;
		this.placing = placing;
		for (const canvas of this.canvases) {
			canvas.wrapperEl.toggleClass(PLACING_CLASS, placing);
			canvas.cardMenuEl
				?.querySelector(`.${BUTTON_CLASS}`)
				?.toggleClass('is-active', placing);
		}
		if (!silent) {
			new Notice(
				placing
					? 'Point placement on: click the canvas to add points, press Escape to stop.'
					: 'Point placement off.',
			);
		}
	}

	/** True when the pointer is on the canvas background, not on a node or control. */
	private isEmptyCanvasSpace(target: HTMLElement): boolean {
		return !target.closest(
			'.canvas-node, .canvas-edges path, .canvas-controls, .canvas-card-menu, .canvas-menu-container, .menu, input, textarea, button',
		);
	}

	private addToolbarButton(canvas: Canvas): HTMLElement | null {
		const menu = canvas.cardMenuEl;
		if (!menu) return null;
		const button = menu.createDiv({ cls: ['canvas-card-menu-button', BUTTON_CLASS] });
		setIcon(button, 'circle-dot');
		setTooltip(button, 'Place points', { placement: 'top' });
		button.toggleClass('is-active', this.placing);
		button.addEventListener('click', () => this.setPlacing(!this.placing));
		return button;
	}
}
