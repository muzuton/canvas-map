import { Notice, TFile, type Menu } from 'obsidian';
import type MapSidianPlugin from '../../main';
import type { CanvasFeature } from '../feature';
import type { CanvasTool } from '../../tools/tool';
import type { Canvas, CanvasNode, Position } from '../../canvas/types';
import {
	addNodeToCanvas,
	getActiveCanvas,
	getCanvasFilePath,
	getNodeData,
	getSelectedNodes,
	getViewportCenter,
	onCanvasNodeMenu,
	updateNodeData,
} from '../../canvas/canvas-utils';
import { FileSuggestModal } from '../../ui/file-suggest-modal';
import {
	createPointData,
	getPointFile,
	getPointLink,
	isPointData,
	withPointLink,
} from './point-data';
import { DOT_CLASS, POINT_CLASS, renderPoint, resolvePointLink } from './point-renderer';

const TARGET_CLASS = 'mapsidian-target-is-point';
/** Max pointer travel, in screen pixels, for a press to count as a click. */
const CLICK_SLOP = 4;

/**
 * Points: small round markers on the canvas.
 *
 * - "Place points" tool (toolbar button or command): click empty canvas space
 *   to drop a point; Escape stops.
 * - Command "Add point at center of view".
 * - A point can be linked to a note: double-click it (or use its right-click
 *   menu) to choose a note. It then shows a small symbol; clicking the symbol
 *   opens the note. "Remove note link" turns it back into a plain dot.
 * - Points keep a fixed size and grow slightly when you zoom out, like map
 *   markers. Use the core color picker to color them.
 */
export class PointsFeature implements CanvasFeature {
	readonly id = 'points';

	private plugin!: MapSidianPlugin;

	private readonly placeTool: CanvasTool = {
		id: 'points',
		name: 'Place points',
		icon: 'circle-dot',
		onEmptySpacePointerDown: (canvas, evt) => {
			this.addPoint(canvas, canvas.posFromEvt(evt));
			return true;
		},
	};

	onload(plugin: MapSidianPlugin): void {
		this.plugin = plugin;
		plugin.tools.register(this.placeTool);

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
			id: 'link-point-to-note',
			name: 'Link selected point to a note',
			checkCallback: (checking) => {
				const node = this.getSelectedPoint();
				if (!node) return false;
				if (!checking) this.chooseLink(node);
				return true;
			},
		});

		plugin.addCommand({
			id: 'unlink-point',
			name: 'Turn selected point back into a plain dot',
			checkCallback: (checking) => {
				const node = this.getSelectedPoint();
				if (!node || !this.getLink(node)) return false;
				if (!checking) this.setLink(node, null);
				return true;
			},
		});

		plugin.registerEvent(
			onCanvasNodeMenu(plugin.app, (menu, node) => this.addNodeMenuItems(menu, node)),
		);

		// Re-check linked points when notes are created, renamed or deleted.
		plugin.registerEvent(
			plugin.app.metadataCache.on('resolved', () => plugin.canvasManager.refreshAll()),
		);

		// Follow a renamed note, so a linked point does not turn into a "?"
		// and the wikilink in the saved file stays correct.
		plugin.registerEvent(
			plugin.app.vault.on('rename', (file, oldPath) => {
				if (file instanceof TFile) this.handleRename(file, oldPath);
			}),
		);
	}

	attachCanvas(canvas: Canvas): () => void {
		const cleanups: (() => void)[] = [];

		// A click (press and release without dragging) on a linked point's
		// symbol opens the note. Dragging still moves the point as usual.
		let down: { x: number; y: number; node: CanvasNode } | null = null;
		const onPointerDown = (evt: PointerEvent) => {
			down = null;
			if (evt.button !== 0) return;
			const node = this.pointFromEvent(canvas, evt);
			const onDot = !!(evt.target as HTMLElement | null)?.closest(`.${DOT_CLASS}`);
			if (node && onDot && this.getLink(node)) down = { x: evt.clientX, y: evt.clientY, node };
		};
		const onPointerUp = (evt: PointerEvent) => {
			const start = down;
			down = null;
			if (!start || evt.button !== 0) return;
			if (Math.hypot(evt.clientX - start.x, evt.clientY - start.y) > CLICK_SLOP) return;
			this.openLink(start.node, evt);
		};
		const onDblClick = (evt: MouseEvent) => {
			const node = this.pointFromEvent(canvas, evt);
			if (!node) return;
			// Stop core Canvas from opening the text editor on the point.
			evt.preventDefault();
			evt.stopPropagation();
			// A linked point already opened its note on the first click.
			if (!this.getLink(node) && !canvas.readonly) this.chooseLink(node);
		};
		canvas.wrapperEl.addEventListener('pointerdown', onPointerDown, { capture: true });
		canvas.wrapperEl.addEventListener('pointerup', onPointerUp, { capture: true });
		canvas.wrapperEl.addEventListener('dblclick', onDblClick, { capture: true });
		cleanups.push(() => {
			canvas.wrapperEl.removeEventListener('pointerdown', onPointerDown, { capture: true });
			canvas.wrapperEl.removeEventListener('pointerup', onPointerUp, { capture: true });
			canvas.wrapperEl.removeEventListener('dblclick', onDblClick, { capture: true });
		});

		// Tag the resize/connect overlay when it is over a point, so styles.css
		// can turn off resizing (points keep their size) but keep connections.
		const layer = canvas.nodeInteractionLayer;
		if (layer?.interactionEl) {
			const update = () => {
				const target = layer.target;
				layer.interactionEl.toggleClass(
					TARGET_CLASS,
					!!target && isPointData(getNodeData(target)),
				);
			};
			const observer = new MutationObserver(update);
			observer.observe(layer.interactionEl, { attributes: true, attributeFilter: ['style'] });
			cleanups.push(() => {
				observer.disconnect();
				layer.interactionEl.removeClass(TARGET_CLASS);
			});
		}

		return () => {
			cleanups.forEach((fn) => fn());
			for (const node of canvas.nodes.values()) {
				node.nodeEl?.removeClass(POINT_CLASS, 'is-linked', 'is-unresolved');
				node.nodeEl?.querySelector(`.${DOT_CLASS}`)?.remove();
			}
		};
	}

	decorateNode(node: CanvasNode): void {
		const data = getNodeData(node);
		// A point is always square; undo any resize that slipped through.
		if (isPointData(data) && Math.abs(node.width - node.height) > 0.5) {
			const size = Math.min(node.width, node.height);
			updateNodeData(node, {
				...data,
				x: Math.round(node.x + (node.width - size) / 2),
				y: Math.round(node.y + (node.height - size) / 2),
				width: size,
				height: size,
			});
		}
		renderPoint(this.plugin.app, node);
	}

	addPoint(canvas: Canvas, center: Position): void {
		const { pointSize, pointColor } = this.plugin.settings;
		const node = addNodeToCanvas(canvas, createPointData(center, pointSize, pointColor));
		if (node) renderPoint(this.plugin.app, node);
	}

	private addNodeMenuItems(menu: Menu, node: CanvasNode): void {
		const data = getNodeData(node);
		if (!isPointData(data) || node.canvas.readonly) return;
		const linked = !!getPointLink(data);

		if (linked) {
			menu.addItem((item) =>
				item
					.setSection('mapsidian')
					.setTitle('Open linked note')
					.setIcon('file-text')
					.onClick(() => this.openLink(node)),
			);
		}
		menu.addItem((item) =>
			item
				.setSection('mapsidian')
				.setTitle(linked ? 'Change linked note…' : 'Link to note…')
				.setIcon('link')
				.onClick(() => this.chooseLink(node)),
		);
		if (linked) {
			menu.addItem((item) =>
				item
					.setSection('mapsidian')
					.setTitle('Turn back into dot')
					.setIcon('circle-dot')
					.onClick(() => this.setLink(node, null)),
			);
		}
	}

	private chooseLink(node: CanvasNode): void {
		const canvasPath = getCanvasFilePath(node.canvas);
		new FileSuggestModal(
			this.plugin.app,
			(file) => this.setLink(node, file),
			canvasPath,
		).open();
	}

	private setLink(node: CanvasNode, file: TFile | null): void {
		const data = getNodeData(node);
		if (!isPointData(data)) return;
		const linktext = file
			? this.plugin.app.metadataCache.fileToLinktext(file, getCanvasFilePath(node.canvas), true)
			: null;
		updateNodeData(node, withPointLink(data, linktext, file?.path ?? null));
		renderPoint(this.plugin.app, node);
	}

	/** Rewrites the note link of points that pointed at a renamed file. */
	private handleRename(file: TFile, oldPath: string): void {
		const oldLink = oldPath.replace(/\.md$/i, '');
		this.plugin.canvasManager.forEachCanvas((canvas) => {
			const canvasPath = getCanvasFilePath(canvas);
			for (const node of canvas.nodes.values()) {
				const data = getNodeData(node);
				if (!isPointData(data)) continue;
				const link = getPointLink(data);
				if (getPointFile(data) !== oldPath && link !== oldPath && link !== oldLink) continue;
				const linktext = this.plugin.app.metadataCache.fileToLinktext(file, canvasPath, true);
				updateNodeData(node, withPointLink(data, linktext, file.path));
				renderPoint(this.plugin.app, node);
			}
		});
	}

	private openLink(node: CanvasNode, evt?: MouseEvent): void {
		const data = getNodeData(node);
		if (!isPointData(data)) return;
		const link = getPointLink(data);
		if (!link) return;
		if (!resolvePointLink(this.plugin.app, node, data)) {
			new Notice(`Note not found: ${link}`);
			return;
		}
		// Ctrl/Cmd-click opens in a split; otherwise use the setting. Opening in
		// the same tab would replace the canvas, so the default is a new tab.
		const mod = !!evt && (evt.ctrlKey || evt.metaKey);
		const target = mod ? 'split' : this.plugin.settings.openLinksIn;
		const leaf =
			target === 'same' ? false : target === 'split' ? ('split' as const) : ('tab' as const);
		void this.plugin.app.workspace.openLinkText(link, getCanvasFilePath(node.canvas), leaf);
	}

	private getLink(node: CanvasNode): string | null {
		const data = getNodeData(node);
		return isPointData(data) ? getPointLink(data) : null;
	}

	private getSelectedPoint(): CanvasNode | null {
		const canvas = getActiveCanvas(this.plugin.app);
		if (!canvas || canvas.readonly) return null;
		const selected = getSelectedNodes(canvas);
		const node = selected.length === 1 ? selected[0] : undefined;
		return node && isPointData(getNodeData(node)) ? node : null;
	}

	private pointFromEvent(canvas: Canvas, evt: MouseEvent): CanvasNode | null {
		const nodeEl = (evt.target as HTMLElement | null)?.closest<HTMLElement>(`.${POINT_CLASS}`);
		if (!nodeEl) return null;
		for (const node of canvas.nodes.values()) {
			if (node.nodeEl === nodeEl) return node;
		}
		return null;
	}
}
