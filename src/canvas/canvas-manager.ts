import type MapSidianPlugin from '../main';
import type { CanvasFeature } from '../features/feature';
import type { Canvas } from './types';
import { getOpenCanvases } from './canvas-utils';

/**
 * Keeps track of open canvases and hands each one to every feature.
 *
 * It also watches each canvas for new node elements (new nodes, undo, paste,
 * file reloads) so features can decorate them.
 */
export class CanvasManager {
	private attached = new Map<Canvas, () => void>();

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
				console.error(`MapSidian: feature "${feature.id}" failed to attach`, e);
			}
		}

		// Decorate nodes whenever node elements are added to the canvas.
		let scheduled = false;
		const schedule = () => {
			if (scheduled) return;
			scheduled = true;
			window.requestAnimationFrame(() => {
				scheduled = false;
				this.decorate(canvas);
			});
		};
		const observer = new MutationObserver(schedule);
		if (canvas.canvasEl) {
			observer.observe(canvas.canvasEl, { childList: true });
		}
		cleanups.push(() => observer.disconnect());

		// Every change to the canvas (color, undo/redo, edits) ends in a save
		// request; re-decorate then too, since those don't add elements.
		const original = canvas.requestSave;
		if (typeof original === 'function') {
			const wrapped = function (this: Canvas) {
				original.call(this);
				schedule();
			};
			canvas.requestSave = wrapped;
			cleanups.push(() => {
				if (canvas.requestSave === wrapped) canvas.requestSave = original;
			});
		}

		this.attached.set(canvas, () => cleanups.forEach((fn) => fn()));
		this.decorate(canvas);
	}

	private decorate(canvas: Canvas): void {
		for (const node of canvas.nodes.values()) {
			for (const feature of this.features) {
				try {
					feature.decorateNode?.(node);
				} catch (e) {
					console.error(`MapSidian: feature "${feature.id}" failed to decorate a node`, e);
				}
			}
		}
	}
}
