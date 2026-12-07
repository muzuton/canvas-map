import type { Canvas, Position } from './types';

/** How many rings of grid points are drawn around the nearest one. */
const RINGS = 3;

/**
 * The grid shown around the pointer while a tool that works on the point grid
 * is active ("Place points", "Draw grid border").
 *
 * The nearest grid point — the one a click would snap to — is drawn white, and
 * the points around it fade out ring by ring, so you can see where you can
 * start before you press. It is a hint only: nothing is created, and the dots
 * are painted behind the nodes, so they never cover a card or a point.
 *
 * The dots live in canvas coordinates inside `canvasEl`, like the stroke draft,
 * so they pan and zoom with the map.
 */
export class GridHint {
	/** Spacing of the grid in canvas pixels; 0 hides the hint. */
	private spacing = 0;
	private pointer: Position | null = null;
	private lastEvent: PointerEvent | null = null;
	private el: HTMLElement | null = null;

	constructor(private readonly canvas: Canvas) {
		canvas.wrapperEl.addEventListener('pointermove', this.onMove, { passive: true });
		canvas.wrapperEl.addEventListener('pointerleave', this.onLeave, { passive: true });
		// Zooming with the wheel does not move the pointer; keep the patch
		// centred on it as the map changes under the cursor.
		canvas.wrapperEl.addEventListener('wheel', this.onWheel, { passive: true });
	}

	/** Shows the hint on a grid of `spacing` canvas pixels; 0 hides it. */
	setSpacing(spacing: number): void {
		const next = spacing > 0 ? spacing : 0;
		if (next === this.spacing) return;
		this.spacing = next;
		this.el?.remove();
		this.el = null;
		if (this.spacing && this.pointer) this.draw();
	}

	/**
	 * Centres the hint on a pointer event without waiting for a move, so a drag
	 * shows the grid from the moment it starts.
	 */
	placeAt(evt: PointerEvent): void {
		this.lastEvent = evt;
		this.pointer = this.canvas.posFromEvt(evt);
		if (this.spacing) this.draw();
	}

	/** Stops listening and removes the hint; the canvas is closing. */
	dispose(): void {
		this.canvas.wrapperEl.removeEventListener('pointermove', this.onMove);
		this.canvas.wrapperEl.removeEventListener('pointerleave', this.onLeave);
		this.canvas.wrapperEl.removeEventListener('wheel', this.onWheel);
		this.el?.remove();
		this.el = null;
		this.pointer = null;
		this.lastEvent = null;
	}

	private readonly onMove = (evt: PointerEvent) => {
		if (!this.spacing) return;
		this.lastEvent = evt;
		this.pointer = this.canvas.posFromEvt(evt);
		this.draw();
	};

	private readonly onWheel = () => {
		if (!this.spacing || !this.lastEvent) return;
		this.pointer = this.canvas.posFromEvt(this.lastEvent);
		this.draw();
	};

	private readonly onLeave = () => {
		this.pointer = null;
		this.el?.removeClass('is-visible');
	};

	private draw(): void {
		const { pointer, spacing } = this;
		if (!pointer || !spacing) return;
		const el = this.ensure();
		// Dots keep a steady size on screen, like map markers.
		const zoom = Math.min(2.5, Math.max(0.4, this.canvas.zoom || 1));
		el.style.setProperty('--mapsidian-grid-hint-scale', `${1 / zoom}`);
		// The nearest grid point, the one a click would land on.
		const x = Math.round(pointer.x / spacing) * spacing;
		const y = Math.round(pointer.y / spacing) * spacing;
		el.style.transform = `translate(${x}px, ${y}px)`;
		el.addClass('is-visible');
	}

	private ensure(): HTMLElement {
		const { canvasEl } = this.canvas;
		const existing = this.el;
		if (existing?.isConnected && existing.parentElement === canvasEl) return existing;
		const el = canvasEl.createDiv({ cls: 'mapsidian-grid-hint' });
		// Behind the nodes, but above the canvas background. Only direct children
		// count: insertBefore needs the node to be a child of canvasEl itself.
		const firstNode = Array.from(canvasEl.children).find((child) =>
			child.classList.contains('canvas-node'),
		);
		canvasEl.insertBefore(el, firstNode ?? null);
		this.el = el;
		this.buildDots(el);
		return el;
	}

	private buildDots(el: HTMLElement): void {
		el.empty();
		const step = this.spacing;
		for (let row = -RINGS; row <= RINGS; row++) {
			for (let col = -RINGS; col <= RINGS; col++) {
				const ring = Math.max(Math.abs(col), Math.abs(row));
				const dot = el.createDiv({ cls: 'mapsidian-grid-hint-dot' });
				dot.dataset.ring = `${ring}`;
				if (!ring) dot.addClass('is-nearest');
				dot.style.left = `${col * step}px`;
				dot.style.top = `${row * step}px`;
			}
		}
	}
}
