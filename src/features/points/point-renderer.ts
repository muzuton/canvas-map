import { Menu, setIcon, setTooltip, TFile, type App } from 'obsidian';
import type { CanvasNode } from '../../canvas/types';
import { getCanvasFilePath, getNodeData } from '../../canvas/canvas-utils';
import { applyNodeColor } from '../node-color';
import {
	getPointFile,
	getPointLink,
	getPointSize,
	isPointData,
	type PointNodeData,
} from './point-data';

export const POINT_CLASS = 'mapsidian-point';
export const DOT_CLASS = 'mapsidian-point-dot';
export const POINT_ACTIONS_CLASS = 'mapsidian-point-actions';
export const LABEL_CLASS = 'mapsidian-point-label';
const ACTION_CLASS = 'mapsidian-point-action';
const BOUND_FLAG = 'mapsidianBound';
/** Max pointer travel, in screen pixels, for a press on a symbol to count as a click. */
const CLICK_SLOP = 4;
/**
 * Longest name shown under a dot. Dots sit a grid step (40 px by default) apart,
 * so a full note name never fits between two of them; only the start is shown.
 */
const LABEL_MAX_CHARS = 10;

/** What the point's own controls do. Supplied by the points feature. */
export interface PointActions {
	chooseLink(node: CanvasNode): void;
	/** `evt` is the click that opened it, if any: Ctrl/Cmd opens a new tab. */
	openLink(node: CanvasNode, evt?: MouseEvent): void;
	unlink(node: CanvasNode): void;
}

/**
 * Turns a point node's DOM into a dot (or a note symbol for linked points),
 * and gives that dot its own controls.
 *
 * The controls are bound to the dot element itself rather than to the canvas,
 * so they do not depend on Canvas's internal events or on its wrapper staying
 * the same element. Core Canvas still owns the node: we only add a class to
 * `nodeEl` and children inside the node's box. Idempotent.
 */
export function renderPoint(app: App, node: CanvasNode, actions?: PointActions): void {
	const { nodeEl } = node;
	if (!nodeEl) return;
	const box = node.containerEl ?? nodeEl.querySelector<HTMLElement>('.canvas-node-container');
	const data = getNodeData(node);

	if (!isPointData(data)) {
		if (nodeEl.hasClass(POINT_CLASS)) {
			nodeEl.removeClass(POINT_CLASS, 'is-linked', 'is-unresolved');
			box?.querySelector(`.${DOT_CLASS}`)?.remove();
			box?.querySelector(`.${POINT_ACTIONS_CLASS}`)?.remove();
		}
		return;
	}

	nodeEl.addClass(POINT_CLASS);
	// Canvas paints a card's colour itself; the dot has to paint its own.
	applyNodeColor(nodeEl, data);
	nodeEl.style.setProperty('--mapsidian-point-size', `${getPointSize(data)}px`);
	anchorDot(nodeEl, data);
	if (!box) return;

	let dot = box.querySelector<HTMLElement>(`.${DOT_CLASS}`);
	if (!dot) dot = box.createDiv({ cls: DOT_CLASS });

	if (actions) {
		bindDot(dot, node, actions);
		bindActions(box, node, actions);
	}

	const link = getPointLink(data);
	const file = link ? resolvePointLink(app, node, data) : null;
	const key = link ? `${link}|${file?.path ?? ''}` : '';
	if (dot.dataset.link === key) return;
	dot.dataset.link = key;

	nodeEl.toggleClass('is-linked', !!link);
	nodeEl.toggleClass('is-unresolved', !!link && !file);
	renderLabel(box, link, file);
	dot.empty();
	if (link) {
		setIcon(dot, file ? iconForFile(file) : 'file-question');
		const label = file
			? `Ctrl-click to open ${file.basename}`
			: `${link} (note not found)`;
		dot.setAttr('aria-label', label);
		setTooltip(dot, label, { placement: 'top' });
	} else {
		dot.removeAttribute('aria-label');
		setTooltip(dot, 'Double-click to link a note', { placement: 'top' });
	}
}

/** The linked note's name under the dot, like a label on a map. */
function renderLabel(box: HTMLElement, link: string | null, file: TFile | null): void {
	const existing = box.querySelector<HTMLElement>(`.${LABEL_CLASS}`);
	if (!link) {
		existing?.remove();
		return;
	}
	const name = shortLabel(
		file?.basename ?? link.split('/').pop()?.replace(/\.md$/i, '') ?? link,
	);
	if (existing) {
		if (existing.textContent !== name) existing.textContent = name;
		return;
	}
	const label = box.createDiv({ cls: LABEL_CLASS });
	label.textContent = name;
	label.setAttribute('aria-hidden', 'true');
}

/**
 * The name as it is labelled: the first few characters, then an ellipsis. The
 * dot's tooltip keeps the full name, so a shortened label loses nothing.
 */
function shortLabel(name: string): string {
	if (name.length <= LABEL_MAX_CHARS) return name;
	return `${name.slice(0, LABEL_MAX_CHARS).trimEnd()}…`;
}

/**
 * Fixes where the dot sits inside the node, once, from the node's saved box.
 *
 * The dot is normally centred in the box. If Canvas changes a node's box while
 * it is selected or edited, a centred dot would slide with it; with a fixed
 * offset the dot stays exactly where the saved node put it, and still moves
 * with the node when the node is dragged.
 */
function anchorDot(nodeEl: HTMLElement, data: PointNodeData): void {
	if (nodeEl.dataset.mapsidianAnchor) return;
	if (!(data.width > 0) || !(data.height > 0)) return;
	nodeEl.dataset.mapsidianAnchor = '1';
	nodeEl.style.setProperty('--mapsidian-dot-left', `${data.width / 2}px`);
	nodeEl.style.setProperty('--mapsidian-dot-top', `${data.height / 2}px`);
}

/** Click, double-click and right-click, bound directly to the dot. */
function bindDot(dot: HTMLElement, node: CanvasNode, actions: PointActions): void {
	if (dot.dataset[BOUND_FLAG] === '1') return;
	dot.dataset[BOUND_FLAG] = '1';

	const linked = () => {
		const data = getNodeData(node);
		return isPointData(data) && getPointLink(data) ? data : null;
	};

	let down: { x: number; y: number; wasSelected: boolean } | null = null;
	dot.addEventListener('pointerdown', (evt) => {
		if (evt.button !== 0) {
			down = null;
			return;
		}
		// Read the selection before Canvas handles this press: the first click on
		// a linked symbol only selects the point, the next one opens the note.
		const nodeEl = node.nodeEl;
		down = {
			x: evt.clientX,
			y: evt.clientY,
			wasSelected: !!nodeEl && (nodeEl.hasClass('is-selected') || nodeEl.hasClass('is-focused')),
		};
	});

	/*
	 * Clicking an already selected symbol opens the note: in the tab the canvas
	 * is in, or in a new tab with Ctrl/Cmd. The open is deferred so Canvas
	 * finishes its own pointerup handling (a swallowed pointerup would leave the
	 * point being dragged).
	 */
	dot.addEventListener('pointerup', (evt) => {
		const start = down;
		down = null;
		if (!start || evt.button !== 0) return;
		if (Math.hypot(evt.clientX - start.x, evt.clientY - start.y) > CLICK_SLOP) return;
		if (!start.wasSelected) return;
		if (!linked()) return;
		window.setTimeout(() => actions.openLink(node, evt), 0);
	});

	// Unlinked points: double-click to pick a note. Linked points open on the
	// second click above, so this does not open them a second and third time.
	dot.addEventListener('dblclick', (evt) => {
		evt.preventDefault();
		evt.stopPropagation();
		if (!linked()) actions.chooseLink(node);
	});

	// Right-click on the dot: our menu, so it does not depend on Canvas's
	// undocumented node-menu event. It keeps Canvas's own actions available
	// through the node around the dot.
	dot.addEventListener('contextmenu', (evt) => {
		evt.preventDefault();
		evt.stopPropagation();
		showDotMenu(evt, node, actions);
	});
}

/** The link (and, for linked points, unlink) buttons that appear on hover. */
function bindActions(box: HTMLElement, node: CanvasNode, actions: PointActions): void {
	let wrap = box.querySelector<HTMLElement>(`.${POINT_ACTIONS_CLASS}`);
	if (!wrap) {
		wrap = box.createDiv({ cls: POINT_ACTIONS_CLASS });
		addActionButton(wrap, 'link', 'Link to a note', () => actions.chooseLink(node));
		addActionButton(wrap, 'unlink', 'Turn back into a dot', () => actions.unlink(node));
	}
}

function addActionButton(
	wrap: HTMLElement,
	kind: 'link' | 'unlink',
	label: string,
	onActivate: () => void,
): void {
	const button = wrap.createDiv({ cls: [ACTION_CLASS, `is-${kind}`] });
	button.setAttr('role', 'button');
	button.setAttr('tabindex', '0');
	button.setAttr('aria-label', label);
	setTooltip(button, label, { placement: 'top' });
	setIcon(button, kind);
	// Keep Canvas from starting a node drag or treating this as a card click.
	button.addEventListener('pointerdown', (evt) => evt.stopPropagation());
	const activate = (evt: Event) => {
		evt.preventDefault();
		evt.stopPropagation();
		onActivate();
	};
	button.addEventListener('click', activate);
	button.addEventListener('keydown', (evt) => {
		if (evt.key === 'Enter' || evt.key === ' ') activate(evt);
	});
}

function showDotMenu(evt: MouseEvent, node: CanvasNode, actions: PointActions): void {
	const data = getNodeData(node);
	if (!isPointData(data)) return;
	const linked = !!getPointLink(data);
	const menu = new Menu();
	if (linked) {
		menu.addItem((item) =>
			item
				.setTitle('Open linked note')
				.setIcon('file-text')
				.onClick(() => actions.openLink(node)),
		);
	}
	menu.addItem((item) =>
		item
			.setTitle(linked ? 'Change linked note…' : 'Link to note…')
			.setIcon('link')
			.onClick(() => actions.chooseLink(node)),
	);
	if (linked) {
		menu.addItem((item) =>
			item
				.setTitle('Turn back into dot')
				.setIcon('circle-dot')
				.onClick(() => actions.unlink(node)),
		);
	}
	// Menu exposes no width option; tag its element so styles.css can give our
	// short entries a roomier width than Obsidian's default menu.
	const dom = (menu as unknown as { dom?: HTMLElement }).dom;
	dom?.addClass('mapsidian-point-menu');
	menu.showAtMouseEvent(evt);
}

/** The vault file a linked point points to, or null. */
export function resolvePointLink(app: App, node: CanvasNode, data: PointNodeData): TFile | null {
	const link = getPointLink(data);
	if (!link) return null;

	// The stored path survives renames; the wikilink text is the fallback for
	// points linked by older versions and for files opened from outside.
	const stored = getPointFile(data);
	if (stored) {
		const file = app.vault.getAbstractFileByPath(stored);
		if (file instanceof TFile) return file;
	}

	const path = link.split('#')[0] ?? link;
	return app.metadataCache.getFirstLinkpathDest(path, getCanvasFilePath(node.canvas));
}

function iconForFile(file: TFile): string {
	switch (file.extension) {
		case 'md':
			return 'file-text';
		case 'canvas':
			return 'layout-dashboard';
		case 'pdf':
			return 'file-type';
		case 'png':
		case 'jpg':
		case 'jpeg':
		case 'gif':
		case 'svg':
		case 'webp':
			return 'image';
		default:
			return 'file';
	}
}
