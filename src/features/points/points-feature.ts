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
	getPointSize,
	isPointData,
	pointBoxSize,
	withPointGeometry,
	withPointLink,
} from './point-data';
import {
	DOT_CLASS,
	POINT_ACTIONS_CLASS,
	POINT_CLASS,
	renderPoint,
	resolvePointLink,
	type PointActions,
} from './point-renderer';

const TARGET_CLASS = 'mapsidian-target-is-point';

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

	/** The dot's own controls call back into this feature. */
	private readonly actions: PointActions = {
		chooseLink: (node) => this.chooseLink(node),
		openLink: (node, evt) => this.openLink(node, evt),
		unlink: (node) => this.setLink(node, null),
	};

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

		// Click, double-click and right-click are handled by each dot itself
		// (see point-renderer.ts), so they keep working when Canvas swaps its DOM.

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
				node.nodeEl?.querySelector(`.${POINT_ACTIONS_CLASS}`)?.remove();
			}
		};
	}

	decorateNode(node: CanvasNode): void {
		const data = getNodeData(node);
		if (isPointData(data)) {
			// A point keeps its size, and its box stays large enough that
			// Canvas's edge handles sit beside the dot, not on top of it.
			const linked = !!getPointLink(data);
			const box = pointBoxSize(getPointSize(data), linked);
			const fitted =
				Math.abs(node.width - box) <= 0.5 && Math.abs(node.height - box) <= 0.5;
			if (!fitted || data.mapsidian.size === undefined) {
				updateNodeData(node, withPointGeometry(data, linked));
			}
		}
		renderPoint(this.plugin.app, node, this.actions);
	}

	addPoint(canvas: Canvas, center: Position): void {
		const { pointSize, pointColor } = this.plugin.settings;
		const node = addNodeToCanvas(canvas, createPointData(center, pointSize, pointColor));
		if (node) renderPoint(this.plugin.app, node, this.actions);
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
		try {
			const canvasPath = node.canvas ? getCanvasFilePath(node.canvas) : '';
			new FileSuggestModal(
				this.plugin.app,
				(file) => this.setLink(node, file),
				canvasPath,
			).open();
		} catch (error) {
			console.error('MapSidian: could not open the note picker', error);
			new Notice('Could not open the note picker. See the developer console.');
		}
	}

	private setLink(node: CanvasNode, file: TFile | null): void {
		const data = getNodeData(node);
		if (!isPointData(data)) return;
		const canvasPath = node.canvas ? getCanvasFilePath(node.canvas) : '';
		const linktext = file
			? this.plugin.app.metadataCache.fileToLinktext(file, canvasPath, true)
			: null;
		// The note symbol is bigger than a dot, so the node box grows with it.
		updateNodeData(
			node,
			withPointGeometry(withPointLink(data, linktext, file?.path ?? null), !!file),
		);
		renderPoint(this.plugin.app, node, this.actions);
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
				updateNodeData(
					node,
					withPointGeometry(withPointLink(data, linktext, file.path), true),
				);
				renderPoint(this.plugin.app, node, this.actions);
			}
		});
	}

	private openLink(node: CanvasNode, evt?: MouseEvent): void {
		const data = getNodeData(node);
		if (!isPointData(data)) return;
		const file = resolvePointLink(this.plugin.app, node, data);
		if (!file) {
			new Notice(`Note not found: ${getPointLink(data) ?? ''}`);
			return;
		}
		// Ctrl/Cmd-click opens in a split; otherwise use the setting. Opening in
		// the same tab would replace the canvas, so the default is a new tab.
		const mod = !!evt && (evt.ctrlKey || evt.metaKey);
		const target = mod ? 'split' : this.plugin.settings.openLinksIn;
		const { workspace } = this.plugin.app;
		const leaf = target === 'same' ? workspace.getLeaf(false) : workspace.getLeaf(target);
		void leaf.openFile(file, { active: true });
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

}
