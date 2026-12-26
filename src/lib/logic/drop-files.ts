// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Files dragged from another program into a conversation (desktop `FileDropped`).

/** Whether a drag holds files; the drags inside the app hold text. */
export function hasFiles(types: readonly string[] | undefined): boolean {
	return !!types?.includes('Files');
}

/** The files of a drop. A folder cannot be sent; `folder` tells that there was one. */
export function droppedFiles(items: ArrayLike<DataTransferItem>, files: ArrayLike<File>): { files: File[]; folder: boolean } {
	const dropped = Array.from(items).filter((i) => i.kind === 'file');
	if (!dropped.length) return { files: Array.from(files), folder: false };
	const plain = dropped.filter((i) => !i.webkitGetAsEntry?.()?.isDirectory);
	return { files: plain.map((i) => i.getAsFile()).filter((f) => f !== null), folder: plain.length < dropped.length };
}

const inside = (e: DragEvent, selector: string) => e.target instanceof Element && !!e.target.closest(selector);

/** Takes files dropped anywhere on `pane`. `over` tells whether some are held above it. Returns
 * what ends it. */
export function takeFiles(pane: HTMLElement, over: (on: boolean) => void, drop: (dropped: { files: File[]; folder: boolean }) => void): () => void {
	const mine = (e: DragEvent) => hasFiles(e.dataTransfer?.types) && !inside(e, 'dialog');
	const move = (e: DragEvent) => {
		if (!mine(e)) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
		over(true);
	};
	const leave = (e: DragEvent) => {
		if (!(e.relatedTarget instanceof Node && pane.contains(e.relatedTarget))) over(false);
	};
	const take = (e: DragEvent) => {
		over(false);
		if (!mine(e) || !e.dataTransfer) return;
		e.preventDefault();
		drop(droppedFiles(e.dataTransfer.items, e.dataTransfer.files));
	};
	pane.addEventListener('dragenter', move);
	pane.addEventListener('dragover', move);
	pane.addEventListener('dragleave', leave);
	pane.addEventListener('drop', take);
	return () => {
		pane.removeEventListener('dragenter', move);
		pane.removeEventListener('dragover', move);
		pane.removeEventListener('dragleave', leave);
		pane.removeEventListener('drop', take);
	};
}

/** A file dropped where nothing takes it: the browser would leave the app and show the file. */
export function keepPage(win: Window): () => void {
	const refuse = (e: DragEvent) => {
		if (e.defaultPrevented || !hasFiles(e.dataTransfer?.types) || inside(e, 'input[type=file]')) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
	};
	win.addEventListener('dragover', refuse);
	win.addEventListener('drop', refuse);
	return () => {
		win.removeEventListener('dragover', refuse);
		win.removeEventListener('drop', refuse);
	};
}
