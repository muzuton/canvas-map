import { TFile, TFolder, type App } from 'obsidian';

/**
 * Reading the vault item that is being dragged over the canvas.
 *
 * Obsidian routes its own drags through `app.dragManager` (undocumented, so it
 * is typed minimally here); `draggable` is set at dragstart and kept until the
 * drag ends. The DOM payload also carries an `obsidian://open?vault=…&file=…`
 * URI in `text/uri-list`/`text/plain`, which is the fallback for the drop: by
 * then the drag manager may already have let go of the drag.
 */
interface DraggableLike {
	file?: unknown;
	files?: unknown[];
}

interface DragManagerLike {
	draggable?: DraggableLike | null;
}

function draggable(app: App): DraggableLike | null {
	const manager = (app as unknown as { dragManager?: DragManagerLike }).dragManager;
	return manager?.draggable ?? null;
}

export function noteAtPath(app: App, path: string): TFile | null {
	const file = app.vault.getAbstractFileByPath(path);
	return file instanceof TFile ? file : null;
}

export function folderAtPath(app: App, path: string): TFolder | null {
	const file = app.vault.getAbstractFileByPath(path);
	return file instanceof TFolder ? file : null;
}

/** A dragged vault item as a note, whether it is a TFile or a plain object. */
function asNote(app: App, item: unknown): TFile | null {
	if (item instanceof TFile) return item;
	const path = (item as { path?: unknown } | null)?.path;
	return typeof path === 'string' ? noteAtPath(app, path) : null;
}

/** A dragged vault item as a folder, whether it is a TFolder or a plain object. */
function asFolder(app: App, item: unknown): TFolder | null {
	if (item instanceof TFolder) return item;
	const path = (item as { path?: unknown } | null)?.path;
	return typeof path === 'string' ? folderAtPath(app, path) : null;
}

function draggedItems(current: DraggableLike): unknown[] {
	return [current.file, ...(current.files ?? [])];
}

/** The note in a drag description, if it names one. */
export function noteFromDraggable(app: App, value: unknown): TFile | null {
	if (!value || typeof value !== 'object') return null;
	for (const item of draggedItems(value)) {
		const note = asNote(app, item);
		if (note) return note;
	}
	return null;
}

/** The folder in a drag description, if it names one. */
export function folderFromDraggable(app: App, value: unknown): TFolder | null {
	if (!value || typeof value !== 'object') return null;
	for (const item of draggedItems(value)) {
		const folder = asFolder(app, item);
		if (folder) return folder;
	}
	return null;
}

/** The note being dragged, if Obsidian's drag manager knows it. */
export function draggedNote(app: App): TFile | null {
	return noteFromDraggable(app, draggable(app));
}

/** The folder being dragged, if Obsidian's drag manager knows it. */
export function draggedFolder(app: App): TFolder | null {
	return folderFromDraggable(app, draggable(app));
}

/**
 * True while a vault item is being dragged: a note or folder from the file
 * explorer, or a file dragged in from the OS. A canvas card, tab or selected
 * text is not a vault drag.
 */
export function draggingVaultItem(app: App, evt: DragEvent): boolean {
	// Obsidian knows its own drags; trust what it says instead of the payload.
	const current = draggable(app);
	if (current) return !!draggedNote(app) || !!draggedFolder(app);
	const types = evt.dataTransfer?.types;
	return !!types && (types.includes('Files') || types.includes('text/uri-list'));
}

/** The note being dropped, or null when the drop is not a vault note. */
export function droppedNote(app: App, evt: DragEvent): TFile | null {
	const known = draggedNote(app);
	if (known) return known;
	// A drag the drag manager knows but that is not a note: a folder, a link.
	if (draggable(app)) return null;

	const data = evt.dataTransfer;
	if (!data) return null;
	for (const type of ['text/uri-list', 'text/plain']) {
		const value = data.getData(type).trim();
		if (value.startsWith('obsidian://')) {
			const file = fileFromUri(app, value);
			if (file) return file;
		}
	}
	return null;
}

/** The folder being dropped, or null when the drop is not a vault folder. */
export function droppedFolder(app: App, evt: DragEvent): TFolder | null {
	const known = draggedFolder(app);
	if (known) return known;
	if (draggable(app)) return null;

	const data = evt.dataTransfer;
	if (!data) return null;
	for (const type of ['text/uri-list', 'text/plain']) {
		const value = data.getData(type).trim();
		if (!value.startsWith('obsidian://')) continue;
		const folder = folderFromUri(app, value);
		if (folder) return folder;
	}
	return null;
}

function fileFromUri(app: App, uri: string): TFile | null {
	try {
		const path = new URL(uri).searchParams.get('file');
		return path ? findNote(app, path) : null;
	} catch {
		return null;
	}
}

function folderFromUri(app: App, uri: string): TFolder | null {
	try {
		const path = new URL(uri).searchParams.get('file');
		return path ? findFolder(app, path) : null;
	} catch {
		return null;
	}
}

/** A note by vault path, link path or name: Obsidian's URI drops the `.md`. */
function findNote(app: App, raw: string): TFile | null {
	let path = raw;
	try {
		path = decodeURIComponent(raw);
	} catch {
		// A path with a stray % is still usable as it is.
	}
	path = path.replace(/\\/g, '/').replace(/^\/+/, '').trim();
	if (!path) return null;
	return noteAtPath(app, path) ?? app.metadataCache.getFirstLinkpathDest(path, '') ?? null;
}

/** A folder by vault path; folder URIs may carry a trailing slash. */
function findFolder(app: App, raw: string): TFolder | null {
	let path = raw;
	try {
		path = decodeURIComponent(raw);
	} catch {
		// A path with a stray % is still usable as it is.
	}
	path = path.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '').trim();
	if (!path) return null;
	return folderAtPath(app, path) ?? folderAtPath(app, `${path}/`);
}
