import { Modal, type App } from 'obsidian';

export interface ConfirmOptions {
	/** Heading, e.g. "Unlink note?". */
	title: string;
	/** What is about to happen, in one or two sentences. */
	message: string;
	/** Label of the button that carries the action out, e.g. "Delete". */
	confirmText: string;
	/** Paint the confirming button as destructive. */
	danger?: boolean;
}

/**
 * Asks a yes/no question and resolves `true` only when the user confirmed.
 * Used for actions that are easy to trigger by mistake, such as dropping a
 * dot's note link or deleting a linked dot.
 */
export function confirmAction(app: App, options: ConfirmOptions): Promise<boolean> {
	return new Promise((resolve) => new ConfirmModal(app, options, resolve).open());
}

class ConfirmModal extends Modal {
	private answered = false;

	constructor(
		app: App,
		private readonly options: ConfirmOptions,
		private readonly answer: (confirmed: boolean) => void,
	) {
		super(app);
	}

	onOpen(): void {
		const { titleEl, contentEl, modalEl } = this;
		modalEl.addClass('mod-confirmation');
		titleEl.setText(this.options.title);
		contentEl.createEl('p', { text: this.options.message });

		const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
		const cancel = buttons.createEl('button', { text: 'Cancel' });
		cancel.addEventListener('click', () => this.close());
		// Cancel has the focus, so a stray Enter does nothing.
		window.setTimeout(() => cancel.focus(), 0);

		const confirm = buttons.createEl('button', {
			text: this.options.confirmText,
			cls: this.options.danger ? 'mod-warning' : 'mod-cta',
		});
		confirm.addEventListener('click', () => {
			this.answered = true;
			this.answer(true);
			this.close();
		});
	}

	onClose(): void {
		this.contentEl.empty();
		if (!this.answered) this.answer(false);
	}
}
