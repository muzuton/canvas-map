import type { AllCanvasNodeData } from 'obsidian/canvas';
import type MapSidianPlugin from '../main';
import type { CanvasFeature } from '../features/feature';
import { MAPSIDIAN_KEY, getMapSidianMeta } from '../features/node-meta';
import { POINT_CLASS } from '../features/points/point-renderer';
import { GRID_STROKE_CLASS, STROKE_CLASS } from '../features/strokes/stroke-renderer';
import type { Canvas, CanvasNode } from './types';
import { getNodeData, getOpenCanvases } from './canvas-utils';

/**
 * How long a data change waits before nodes are drawn again, in ms.
 *
 * Zooming and panning save the view on every step, and every save used to mean
 * a pass over every node on the canvas. Waiting for the steps to settle turns a
 * whole gesture into one pass, which is what a big map notices.
 */
const DECORATE_SETTLE = 100;

/** What a node's element was last drawn from. */
interface Decoration {
	el: HTMLElement | null;
	key: string;
	generation: number;
}

/**
 * Keeps track of open canvases and hands each one to every feature.
 *
 * It also watches each canvas for new node elements (new nodes, undo, paste,
 * file reloads) so features can decorate them, and remembers what each node was
 * last drawn from, so a node whose data did not change is left alone.
 */
export class CanvasManager {
	private attached = new Map<Canvas, () => void>();
	/** Per node: the element and data its decoration was drawn from. */
	private drawn = new WeakMap<CanvasNode, Decoration>();
	/**
	 * Bumped when a node's data no longer tells the whole story (the vault
	 * changed, or node elements were added), so cached drawings are drawn again.
	 */
	private generation = 0;

	constructor(
		private plugin: MapSidianPlugin,
		private features: CanvasFeature[],
	) {}

	load(): void {
		const { workspace } = this.plugin.app;
		workspace.onLayoutReady(() => this.sync());
		this.plugin.registerEvent(workspace.on('layout-change', () => this.sync()));
		this.plugin.registerEvent(workspace.on('active-leaf-change', () => this.sync()));
	}

	unload(): void {
		for (const detach of this.attached.values()) detach();
		this.attached.clear();
	}

	/** Re-run every feature's node decoration on every open canvas. */
	refreshAll(): void {
		// The vault changed (links resolved, notes renamed or deleted), which the
		// node data does not show: draw every node once more.
		this.generation++;
		for (const canvas of this.attached.keys()) this.decorate(canvas);
	}

	refresh(canvas: Canvas): void {
		this.decorate(canvas);
	}

	/** Runs `callback` for every canvas currently open. */
	forEachCanvas(callback: (canvas: Canvas) => void): void {
		for (const canvas of this.attached.keys()) callback(canvas);
	}

	private sync(): void {
		const open = new Set(getOpenCanvases(this.plugin.app));

		for (const [canvas, detach] of this.attached) {
			if (!open.has(canvas)) {
				detach();
				this.attached.delete(canvas);
			}
		}
		for (const canvas of open) {
			if (!this.attached.has(canvas)) this.attach(canvas);
		}
	}

	private attach(canvas: Canvas): void {
		const cleanups: (() => void)[] = [];

		for (const feature of this.features) {
			try {
				const cleanup = feature.attachCanvas?.(canvas);
				if (cleanup) cleanups.push(cleanup);
			} catch (e) {
				console.error(`Canvas Map: feature "${feature.id}" failed to attach`, e);
			}
		}

		let frame = 0;
		let timer = 0;
		const run = () => {
			if (frame) window.cancelAnimationFrame(frame);
			if (timer) window.clearTimeout(timer);
			frame = 0;
			timer = 0;
			this.decorate(canvas);
		};

		// Decorate nodes whenever node elements are added to the canvas. A new
		// element changes how the others stack, so those are all drawn again;
		// adding nodes is rare, so this stays responsive.
		const scheduleNow = () => {
			if (frame) return;
			if (timer) window.clearTimeout(timer);
			timer = 0;
			this.generation++;
			frame = window.requestAnimationFrame(run);
		};
		const observer = new MutationObserver(scheduleNow);
		if (canvas.canvasEl) {
			observer.observe(canvas.canvasEl, { childList: true });
		}
		cleanups.push(() => observer.disconnect());

		// Every change to the canvas (color, undo/redo, edits, and the viewport
		// saving on every zoom step) ends in a save request; draw again once the
		// changes have settled. Decoration skips nodes whose data did not change.
		const original = canvas.requestSave;
		if (typeof original === 'function') {
			const wrapped = function (this: Canvas) {
				original.call(this);
				if (frame) return;
				if (timer) window.clearTimeout(timer);
				timer = window.setTimeout(run, DECORATE_SETTLE);
			};
			canvas.requestSave = wrapped;
			cleanups.push(() => {
				if (canvas.requestSave === wrapped) canvas.requestSave = original;
			});
		}

		cleanups.push(() => {
			if (frame) window.cancelAnimationFrame(frame);
			if (timer) window.clearTimeout(timer);
			frame = 0;
			timer = 0;
		});

		// A canvas that is attached again lost the children the features had
		// added to its nodes, so nothing drawn before may be trusted.
		for (const node of canvas.nodes.values()) this.drawn.delete(node);

		this.attached.set(canvas, () => cleanups.forEach((fn) => fn()));
		this.decorate(canvas);
	}

	private decorate(canvas: Canvas): void {
		for (const node of canvas.nodes.values()) {
			const data = getNodeData(node);
			if (!needsDecoration(node, data)) continue;
			const key = decorationKey(data);
			const drawn = this.drawn.get(node);
			// The element is compared as well: Canvas draws a new one for a node
			// that is reloaded, and that element has none of our classes or children.
			if (
				drawn &&
				drawn.generation === this.generation &&
				drawn.el === node.nodeEl &&
				drawn.key === key
			) {
				continue;
			}
			for (const feature of this.features) {
				try {
					feature.decorateNode?.(node);
				} catch (e) {
					console.error(`Canvas Map: feature "${feature.id}" failed to decorate a node`, e);
				}
			}
			this.drawn.set(node, { el: node.nodeEl, key, generation: this.generation });
		}
	}
}

/**
 * True for a node one of our features draws: one with MapSidian data, or one
 * that still carries a feature's class (it has just stopped being ours and
 * needs cleaning up). Everything else — cards, images, text — is left alone.
 */
function needsDecoration(node: CanvasNode, data: AllCanvasNodeData): boolean {
	if (getMapSidianMeta(data)) return true;
	const el = node.nodeEl;
	if (!el) return false;
	return el.hasClass(POINT_CLASS) || el.hasClass(STROKE_CLASS) || el.hasClass(GRID_STROKE_CLASS);
}

/**
 * Everything a node's drawn form is made from. Where the node stands is not in
 * it: a dot or a line looks the same wherever it is, and moving one does not
 * need a redraw.
 */
function decorationKey(data: AllCanvasNodeData): string {
	const meta: unknown = data[MAPSIDIAN_KEY];
	return JSON.stringify([
		data.type,
		data.text ?? '',
		data.color ?? '',
		data.width,
		data.height,
		meta ?? null,
	]);
}
