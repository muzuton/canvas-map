import { Notice, TFile, TFolder, type Menu } from 'obsidian';
import type MapSidianPlugin from '../../main';
import type { CanvasFeature } from '../feature';
import type { CanvasTool } from '../../tools/tool';
import type { Canvas, CanvasNode, Position } from '../../canvas/types';
import {
	addNodeToCanvas,
	addNodesToCanvas,
	getActiveCanvas,
	getCanvasFilePath,
	getNodeData,
	getOpenCanvases,
	getSelectedNodes,
	getViewportCenter,
	onCanvasNodeMenu,
	updateNodeData,
	watchInteractionTarget,
} from '../../canvas/canvas-utils';
import { FileSuggestModal } from '../../ui/file-suggest-modal';
import { confirmAction } from '../../ui/confirm-modal';
import {
	draggedFolder,
	draggedNote,
	draggingVaultItem,
	droppedFolder,
	droppedNote,
	folderFromDraggable,
	noteAtPath,
	noteFromDraggable,
} from './file-drop';
import {
	createLinkedPointData,
	createPointData,
	findFreeSpot,
	getPointCenter,
	getPointFile,
	getPointLink,
	isPointData,
	withPointLink,
} from './point-data';
import {
	DOT_CLASS,
	LABEL_CLASS,
	POINT_ACTIONS_CLASS,
	POINT_CLASS,
	renderPoint,
	resolvePointLink,
	type PointActions,
} from './point-renderer';

const TARGET_CLASS = 'mapsidian-target-is-point';

/** A dot's place on screen, for the drop hit test. */
interface DotBox {
	node: CanvasNode;
	x: number;
	y: number;
	reach: number;
}

/** The files in a folder, in the order their names suggest (1, 2, 10). */
function folderFiles(folder: TFolder): TFile[] {
	const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
	return folder.children
		.filter((child): child is TFile => child instanceof TFile)
		.sort((a, b) => byName.compare(a.basename, b.basename) || byName.compare(a.path, b.path));
}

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
	/** The canvas menu last opened on a node, so a click in it can be traced. */
	private nodeMenu: { menu: Menu; canvas: Canvas } | null = null;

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
		// Placing dots should never select what is already there.
		blocksSelection: true,
		// Show the grid the dot will snap to, so a click lands where it looks.
		gridSpacing: () => this.getGrid(),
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
			onCanvasNodeMenu(plugin.app, (menu, node) => {
				this.nodeMenu = { menu, canvas: node.canvas };
				this.addNodeMenuItems(menu, node);
			}),
		);

		// The selection toolbar's Remove button and the node menu's Delete item
		// follow the same guard as the Delete key. Both are the trash icon, and
		// they act on the current selection.
		plugin.registerDomEvent(window, 'click', (evt) => this.onDeleteClick(evt), {
			capture: true,
		});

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
		// can hide its handles: points keep their size and take no arrows.
		cleanups.push(watchInteractionTarget(canvas, isPointData, TARGET_CLASS));

		// A note dragged from the file explorer onto a dot links the dot.
		cleanups.push(this.watchNoteDrop(canvas));

		// Deleting a linked dot asks first: Delete is easy to press with the
		// wrong thing selected, and the link would be gone with the dot.
		const onKeyDown = (evt: KeyboardEvent) => {
			if (evt.key !== 'Delete' && evt.key !== 'Backspace') return;
			if (evt.ctrlKey || evt.metaKey || evt.altKey) return;
			const target = evt.target as HTMLElement | null;
			if (target?.closest?.('input, textarea, [contenteditable="true"], .menu, .modal-container')) {
				return;
			}
			const selected = getSelectedNodes(canvas);
			if (!this.linkedPoints(selected).length) return;
			evt.preventDefault();
			evt.stopImmediatePropagation();
			void this.confirmAndDelete(canvas, selected);
		};
		window.addEventListener('keydown', onKeyDown, true);
		cleanups.push(() => window.removeEventListener('keydown', onKeyDown, true));

		return () => {
			cleanups.forEach((fn) => fn());
			for (const node of canvas.nodes.values()) {
				node.nodeEl?.removeClass(POINT_CLASS, 'is-linked', 'is-unresolved', 'is-drop-target');
				node.nodeEl?.querySelector(`.${DOT_CLASS}`)?.remove();
				node.nodeEl?.querySelector(`.${LABEL_CLASS}`)?.remove();
				node.nodeEl?.querySelector(`.${POINT_ACTIONS_CLASS}`)?.remove();
			}
		};
	}

	decorateNode(node: CanvasNode): void {
		// Never touch a point's geometry here: Canvas changes a text node's box
		// while it is selected or edited (an empty text card grows), and any
		// "fix" written back from those live values moves the point and saves it.
		// The dot is centred in whatever box the node has, so a point whose box
		// is not square still draws correctly.
		renderPoint(this.plugin.app, node, this.actions);
	}

	addPoint(canvas: Canvas, center: Position): void {
		const { pointColor } = this.plugin.settings;
		const grid = this.getGrid();
		// A dot never lands on another one: a taken grid point gives way to the
		// nearest free one next to it.
		const spot = findFreeSpot(center, grid, this.dotCenters(canvas));
		const node = addNodeToCanvas(canvas, createPointData(spot, pointColor, grid));
		if (node) renderPoint(this.plugin.app, node, this.actions);
	}

	/** The centre of every dot on the canvas, for the free-spot search. */
	private dotCenters(canvas: Canvas): Position[] {
		const centers: Position[] = [];
		for (const node of canvas.nodes.values()) {
			const data = getNodeData(node);
			if (isPointData(data)) centers.push(getPointCenter(data));
		}
		return centers;
	}

	/**
	 * Places one linked dot per file in a folder, in name order, in a row that
	 * starts at the dropped-on dot or at the drop point.
	 *
	 * This is the shortcut for "the files are already in a folder": drag the
	 * folder from the file explorer onto the canvas once and the map gets a dot
	 * per file, instead of each note being linked by hand. Files keep the order
	 * their names suggest, so 1, 2, 10 stays 1, 2, 10.
	 */
	private placeFolderNotes(
		canvas: Canvas,
		folder: TFolder,
		at: Position,
		startDot: CanvasNode | null,
	): void {
		if (canvas.readonly) return;
		const files = folderFiles(folder);
		if (!files.length) {
			new Notice(`"${folder.name}" has no files to link.`);
			return;
		}

		const { pointColor } = this.plugin.settings;
		const grid = this.getGrid();
		const spacing = grid > 0 ? grid : 48;
		const canvasPath = getCanvasFilePath(canvas);
		const data = startDot ? getNodeData(startDot) : null;
		const base =
			data && isPointData(data)
				? { x: data.x + data.width / 2, y: data.y + data.height / 2 }
				: at;

		// The dot the folder was dropped on takes the first file, so that dot does
		// not stay unlinked next to a row it should belong to.
		const [firstFile] = files;
		let first = 0;
		if (startDot && firstFile) {
			this.applyLink(startDot, firstFile);
			first = 1;
		}

		// Every dot in the row takes the next free spot, so a folder dropped on a
		// row that is already used moves along instead of stacking dots.
		const taken = this.dotCenters(canvas);
		const created = files.slice(first).map((file, index) => {
			const spot = findFreeSpot(
				{ x: base.x + spacing * (first + index), y: base.y },
				grid,
				taken,
			);
			taken.push(spot);
			return createLinkedPointData(
				spot,
				this.plugin.app.metadataCache.fileToLinktext(file, canvasPath, true),
				file.path,
				pointColor,
				grid,
			);
		});
		for (const node of addNodesToCanvas(canvas, created)) {
			renderPoint(this.plugin.app, node, this.actions);
		}
		new Notice(`Placed ${files.length} dots for "${folder.name}".`);
	}

	/** The point grid in canvas pixels, or 0 when points are placed freely. */
	private getGrid(): number {
		return this.plugin.settings.pointGrid === 'off'
			? 0
			: Number(this.plugin.settings.pointGrid);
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
			console.error('Canvas Map: could not open the note picker', error);
			new Notice('Could not open the note picker. See the developer console.');
		}
	}

	private setLink(node: CanvasNode, file: TFile | null): void {
		const data = getNodeData(node);
		if (!isPointData(data)) return;
		const link = getPointLink(data);
		// Dropping a link is asked about first; setting one is not.
		if (file || !link) {
			this.applyLink(node, file);
			return;
		}
		void confirmAction(this.plugin.app, {
			title: 'Unlink note?',
			message: `Remove the link from this dot to "${link}"? The note itself is not deleted.`,
			confirmText: 'Unlink',
			danger: true,
		}).then((ok) => {
			if (ok) this.applyLink(node, null);
		});
	}

	private applyLink(node: CanvasNode, file: TFile | null): void {
		const data = getNodeData(node);
		if (!isPointData(data)) return;
		const canvasPath = node.canvas ? getCanvasFilePath(node.canvas) : '';
		const linktext = file
			? this.plugin.app.metadataCache.fileToLinktext(file, canvasPath, true)
			: null;
		updateNodeData(node, withPointLink(data, linktext, file?.path ?? null));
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
				updateNodeData(node, withPointLink(data, linktext, file.path));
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
		// A plain click opens the note in the tab the canvas is in; a Ctrl/Cmd
		// click opens a new tab beside it, leaving the canvas where it is.
		const newTab = !!evt && (evt.ctrlKey || evt.metaKey);
		const { workspace } = this.plugin.app;
		const leaf = workspace.getLeaf(newTab ? 'tab' : false);
		void leaf.openFile(file, { active: true });
	}

	/** The dots in `nodes` that point at a note. */
	private linkedPoints(nodes: CanvasNode[]): CanvasNode[] {
		return nodes.filter((node) => {
			const data = getNodeData(node);
			return isPointData(data) && !!getPointLink(data);
		});
	}

	/** Asks before deleting linked dots, then deletes the whole selection. */
	private async confirmAndDelete(canvas: Canvas, nodes: CanvasNode[]): Promise<void> {
		const linked = this.linkedPoints(nodes);
		if (!linked.length) return;
		if (!(await this.confirmDelete(linked))) return;
		this.deleteNodes(canvas, nodes);
	}

	/** Removes nodes from the canvas, in one undo step. */
	private deleteNodes(canvas: Canvas, nodes: CanvasNode[]): void {
		canvas.pushHistory?.(canvas.getData());
		const remove = canvas.removeNode?.bind(canvas);
		if (remove) {
			for (const node of nodes) remove(node);
		} else {
			// Fallback for versions without removeNode: rewrite the data.
			const ids = new Set(nodes.map((node) => node.id));
			const data = canvas.getData();
			canvas.setData({
				...data,
				nodes: data.nodes.filter((node) => !ids.has(node.id)),
				edges: data.edges.filter(
					(edge) => !ids.has(edge.fromNode) && !ids.has(edge.toNode),
				),
			});
		}
		canvas.requestSave();
	}

	/** Guards a click on a delete control (trash icon) with a linked dot selected. */
	private onDeleteClick(evt: MouseEvent): void {
		if (evt.button !== 0) return;
		const target = evt.target as HTMLElement | null;
		const icon = target?.closest?.('svg[class*="lucide-trash"], [data-icon*="trash"]');
		if (!icon) return;
		const control = icon.closest<HTMLElement>('.menu-item, button, .clickable-icon, [role="button"]');
		if (!control) return;
		const canvas = this.canvasOfDeleteControl(control);
		if (!canvas || canvas.readonly) return;
		const selected = getSelectedNodes(canvas);
		if (!this.linkedPoints(selected).length) return;
		evt.preventDefault();
		evt.stopImmediatePropagation();
		void this.confirmAndDelete(canvas, selected);
	}

	/** The canvas a delete control belongs to: its own toolbar, or its node menu. */
	private canvasOfDeleteControl(control: HTMLElement): Canvas | null {
		for (const canvas of getOpenCanvases(this.plugin.app)) {
			if (canvas.wrapperEl.contains(control)) return canvas;
		}
		const menu = control.closest('.menu');
		const opened = this.nodeMenu;
		if (!menu || !opened) return null;
		const dom = (opened.menu as unknown as { dom?: HTMLElement }).dom;
		if (dom ? dom.contains(control) : getActiveCanvas(this.plugin.app) === opened.canvas) {
			return opened.canvas;
		}
		return null;
	}

	/** Asks before a linked dot (and with it its link) is deleted. */
	private confirmDelete(points: CanvasNode[]): Promise<boolean> {
		const single = points.length === 1 ? points[0] : undefined;
		const message = single
			? `Delete the dot linked to "${this.getLink(single) ?? ''}"? The note itself is not deleted.`
			: `Delete the selection? ${points.length} of the dots are linked to notes. The notes themselves are not deleted.`;
		return confirmAction(this.plugin.app, {
			title: 'Delete linked dot?',
			message,
			confirmText: 'Delete',
			danger: true,
		});
	}

	private getLink(node: CanvasNode): string | null {
		const data = getNodeData(node);
		return isPointData(data) ? getPointLink(data) : null;
	}

	/**
	 * Dropping a note from the file explorer onto a dot links the dot to that
	 * note: the dot lights up while the dragged note hovers it, and the drop is
	 * taken here so Canvas does not drop a card for the same note as well.
	 *
	 * The listeners are on the window in the capture phase: they see the drag
	 * before Canvas's own drop handling, which would otherwise add a card.
	 */
	private watchNoteDrop(canvas: Canvas): () => void {
		const win = canvas.wrapperEl.ownerDocument.defaultView ?? window;
		/** The dot the dragged note is over. */
		let target: CanvasNode | null = null;
		/** The note being dragged, once the drag manager names it. */
		let note: TFile | null = null;
		/** Node ids before the drop, to spot a card Canvas added anyway. */
		let before: Set<string> | null = null;
		/** The drop was taken here, so Canvas did not add a card. */
		let handled = false;
		/** The folder being dragged, once Obsidian's drag manager names it. */
		let folder: TFolder | null = null;
		/** When a folder was last placed, so one drop is only placed once. */
		let folderPlacedAt = 0;
		/** Where the dots are on screen; they do not move during one drag. */
		let boxes: DotBox[] | null = null;

		/** True while the pointer is over this canvas. */
		const inFrame = (evt: DragEvent): boolean => {
			const frame = canvas.wrapperEl.getBoundingClientRect();
			return (
				evt.clientX >= frame.left &&
				evt.clientX <= frame.right &&
				evt.clientY >= frame.top &&
				evt.clientY <= frame.bottom
			);
		};

		/**
		 * Claims the drop for the folder row. Both the window drop listener and the
		 * view's handleDrop can see the same drop; whichever runs first places it.
		 */
		const claimFolderDrop = (): boolean => {
			const now = Date.now();
			if (now - folderPlacedAt < 300) return false;
			folderPlacedAt = now;
			return true;
		};

		const clear = () => {
			const node = target;
			target = null;
			node?.nodeEl?.removeClass('is-drop-target');
		};

		const mark = (node: CanvasNode | null) => {
			if (target === node) return;
			clear();
			if (!node) return;
			target = node;
			node.nodeEl?.addClass('is-drop-target');
		};

		/**
		 * The dot under the pointer, from its on-screen box: the drag ghost and
		 * Obsidian's drop overlay sit above the canvas, so the element under the
		 * pointer cannot be trusted. Linked dots draw twice as large as their box.
		 */
		const locate = (evt: DragEvent): CanvasNode | null => {
			if (!inFrame(evt)) return null;
			boxes ??= this.dotBoxes(canvas);
			let nearest: { node: CanvasNode; distance: number } | null = null;
			for (const box of boxes) {
				const distance = Math.hypot(evt.clientX - box.x, evt.clientY - box.y);
				if (distance > box.reach) continue;
				if (!nearest || distance < nearest.distance) nearest = { node: box.node, distance };
			}
			return nearest?.node ?? null;
		};

		const onDragOver = (evt: DragEvent) => {
			if (canvas.readonly || !draggingVaultItem(this.plugin.app, evt)) {
				clear();
				return;
			}
			const dragged = draggedFolder(this.plugin.app);
			if (dragged) folder ??= dragged;
			const node = locate(evt);
			if (!node) {
				// A folder can be dropped anywhere on the canvas: the row of dots
				// starts at the pointer, not only on an existing dot.
				if (dragged && inFrame(evt)) {
					evt.preventDefault();
					if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'link';
				}
				clear();
				return;
			}
			before ??= new Set(canvas.nodes.keys());
			note ??= draggedNote(this.plugin.app);
			// Claim the drop, and show that it will link rather than add a card.
			evt.preventDefault();
			if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'link';
			mark(node);
		};

		const onDrop = (evt: DragEvent) => {
			const inside = inFrame(evt);
			const node = target ?? locate(evt);
			const folderItem = inside ? (droppedFolder(this.plugin.app, evt) ?? folder) : null;
			const file =
				node && !folderItem ? (droppedNote(this.plugin.app, evt) ?? note) : null;
			const known = before;
			clear();
			before = null;
			note = null;
			folder = null;
			if (!inside || canvas.readonly) return;
			if (folderItem) {
				handled = true;
				evt.preventDefault();
				evt.stopPropagation();
				evt.stopImmediatePropagation();
				if (claimFolderDrop()) {
					this.placeFolderNotes(canvas, folderItem, canvas.posFromEvt(evt), node);
				}
				return;
			}
			if (!node || !file) return;
			handled = true;
			evt.preventDefault();
			evt.stopPropagation();
			evt.stopImmediatePropagation();
			this.setLink(node, file);
			// Canvas may have added its card before this ran: take it away again.
			if (known) this.absorbDroppedCard(canvas, node, known, file);
		};

		const onDragEnd = () => {
			const hovered = target;
			const known = before;
			const dragged = note;
			const wasHandled = handled;
			clear();
			boxes = null;
			before = null;
			note = null;
			folder = null;
			handled = false;
			if (wasHandled || !hovered || !known) return;
			// Canvas may have taken the drop before this could see it.
			win.setTimeout(() => this.absorbDroppedCard(canvas, hovered, known, dragged), 50);
		};

		// Obsidian hands a drop to the view's own handleDrop, which is what adds
		// the file card. Take the drop there as well, and let the original run
		// only when the drop is not on a dot.
		const view = canvas.view;
		const originalDrop =
			typeof view?.handleDrop === 'function' ? view.handleDrop.bind(view) : null;
		const onViewDrop = (evt: DragEvent, draggable: unknown, isOver?: boolean): unknown => {
			if (!originalDrop || evt.type !== 'drop' || canvas.readonly) {
				return originalDrop?.(evt, draggable, isOver);
			}
			if (!inFrame(evt)) return originalDrop(evt, draggable, isOver);
			const node = locate(evt);
			const folderItem =
				folderFromDraggable(this.plugin.app, draggable) ??
				droppedFolder(this.plugin.app, evt);
			if (folderItem) {
				clear();
				if (claimFolderDrop()) {
					this.placeFolderNotes(canvas, folderItem, canvas.posFromEvt(evt), node);
				}
				return undefined;
			}
			const file =
				noteFromDraggable(this.plugin.app, draggable) ?? droppedNote(this.plugin.app, evt);
			if (!node || !file) return originalDrop(evt, draggable, isOver);
			clear();
			this.setLink(node, file);
			return undefined;
		};
		if (view && originalDrop) view.handleDrop = onViewDrop;

		win.addEventListener('dragover', onDragOver, true);
		win.addEventListener('drop', onDrop, true);
		win.addEventListener('dragend', onDragEnd, true);
		return () => {
			win.removeEventListener('dragover', onDragOver, true);
			win.removeEventListener('drop', onDrop, true);
			win.removeEventListener('dragend', onDragEnd, true);
			if (view && view.handleDrop === onViewDrop && originalDrop) {
				view.handleDrop = originalDrop;
			}
			boxes = null;
			clear();
		};
	}

	/**
	 * Removes a card Canvas added for a note that was dropped on a dot, now that
	 * the dot is linked to it. Only a single new file node, matching the dragged
	 * note and sitting where the drop happened, is taken, so an unrelated card
	 * is never touched.
	 */
	private absorbDroppedCard(
		canvas: Canvas,
		dot: CanvasNode,
		known: Set<string>,
		note: TFile | null,
	): void {
		const dotData = getNodeData(dot);
		if (!isPointData(dotData)) return;
		const added = [...canvas.nodes.values()].filter((node) => !known.has(node.id));
		if (added.length !== 1) return;
		const card = added[0];
		if (!card) return;
		const cardData = getNodeData(card);
		if (cardData.type !== 'file') return;
		if (note && cardData.file !== note.path) return;
		const file = note ?? noteAtPath(this.plugin.app, cardData.file);
		if (!file || file.extension !== 'md') return;

		const cx = dotData.x + dotData.width / 2;
		const cy = dotData.y + dotData.height / 2;
		const topLeft = Math.hypot(cardData.x - cx, cardData.y - cy);
		const middle = Math.hypot(
			cardData.x + cardData.width / 2 - cx,
			cardData.y + cardData.height / 2 - cy,
		);
		if (Math.min(topLeft, middle) > 40) return;

		this.setLink(dot, file);
		const remove = canvas.removeNode?.bind(canvas);
		if (remove) remove(card);
		else this.deleteNodes(canvas, [card]);
		canvas.requestSave();
	}

	/** Every dot's on-screen centre and reach, for the drop hit test. */
	private dotBoxes(canvas: Canvas): DotBox[] {
		const boxes: DotBox[] = [];
		for (const node of canvas.nodes.values()) {
			if (!isPointData(getNodeData(node))) continue;
			const rect = node.nodeEl?.getBoundingClientRect();
			if (!rect) continue;
			boxes.push({
				node,
				x: rect.left + rect.width / 2,
				y: rect.top + rect.height / 2,
				reach: Math.max(rect.width, rect.height) * 2 + 8,
			});
		}
		return boxes;
	}

	private getSelectedPoint(): CanvasNode | null {
		const canvas = getActiveCanvas(this.plugin.app);
		if (!canvas || canvas.readonly) return null;
		const selected = getSelectedNodes(canvas);
		const node = selected.length === 1 ? selected[0] : undefined;
		return node && isPointData(getNodeData(node)) ? node : null;
	}

}
