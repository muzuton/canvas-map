import { App, FuzzySuggestModal, TFile } from 'obsidian';

/** Lets the user pick a file from the vault. Notes are listed first. */
export class FileSuggestModal extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		private onChoose: (file: TFile) => void,
		private exclude?: string,
	) {
		super(app);
		this.setPlaceholder('Choose a note to link');
	}

	getItems(): TFile[] {
		return this.app.vault
			.getFiles()
			.filter((f) => f.path !== this.exclude)
			.sort((a, b) => {
				const am = a.extension === 'md' ? 0 : 1;
				const bm = b.extension === 'md' ? 0 : 1;
				return am - bm || b.stat.mtime - a.stat.mtime;
			});
	}

	getItemText(file: TFile): string {
		return file.extension === 'md' ? file.path.slice(0, -3) : file.path;
	}

	onChooseItem(file: TFile): void {
		this.onChoose(file);
	}
}
