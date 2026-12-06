import { setIcon, type App, type TFile } from 'obsidian';
import type { CanvasNode } from '../../canvas/types';
import { getCanvasFilePath, getNodeData } from '../../canvas/canvas-utils';
import { getPointLink, isPointData, type PointNodeData } from './point-data';

export const POINT_CLASS = 'mapsidian-point';
export const DOT_CLASS = 'mapsidian-point-dot';

/**
 * Turns a point node's DOM into a dot (or a note symbol for linked points).
 *
 * Core Canvas still owns the node: we only add a class to `nodeEl` and one
 * child element inside the node's box. `styles.css` hides the card and draws
 * the dot. Idempotent; safe to call as often as needed.
 */
export function renderPoint(app: App, node: CanvasNode): void {
	const { nodeEl } = node;
	if (!nodeEl) return;
	const box = node.containerEl ?? nodeEl.querySelector<HTMLElement>('.canvas-node-container');
	const data = getNodeData(node);

	if (!isPointData(data)) {
		if (nodeEl.hasClass(POINT_CLASS)) {
			nodeEl.removeClass(POINT_CLASS, 'is-linked', 'is-unresolved');
			box?.querySelector(`.${DOT_CLASS}`)?.remove();
		}
		return;
	}

	nodeEl.addClass(POINT_CLASS);
	nodeEl.style.setProperty('--mapsidian-point-size', `${Math.min(node.width, node.height)}px`);
	if (!box) return;

	let dot = box.querySelector<HTMLElement>(`.${DOT_CLASS}`);
	if (!dot) dot = box.createDiv({ cls: DOT_CLASS });

	const link = getPointLink(data);
	const file = link ? resolvePointLink(app, node, data) : null;
	const key = link ? `${link}|${file?.path ?? ''}` : '';
	if (dot.dataset.link === key) return;
	dot.dataset.link = key;

	nodeEl.toggleClass('is-linked', !!link);
	nodeEl.toggleClass('is-unresolved', !!link && !file);
	dot.empty();
	if (link) {
		setIcon(dot, file ? iconForFile(file) : 'file-question');
		dot.setAttr('aria-label', file ? file.basename : `${link} (not found)`);
	} else {
		dot.removeAttribute('aria-label');
	}
}

/** The vault file a linked point points to, or null. */
export function resolvePointLink(app: App, node: CanvasNode, data: PointNodeData): TFile | null {
	const link = getPointLink(data);
	if (!link) return null;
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
