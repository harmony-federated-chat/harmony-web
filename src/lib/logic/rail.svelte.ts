// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The arrangement of the server rail: communities and folders in order, and which folder is
// open. Port of the desktop's `rail.rs`; the backend only stores the result (`layout()`).
import type { Folder, Id, RailEntry, RailItem } from '../backend/types';

/** Folders a user may have (the server enforces the same limit). */
export const MAX_FOLDERS = 50;
/** Characters of a folder's name. */
export const MAX_FOLDER_NAME = 32;
/** The colours offered for folders (`#rrggbb`). */
export const FOLDER_COLORS = ['#5b8def', '#3ba55d', '#e09f3e', '#e05d5d', '#9b6bd6', '#4fb5b5'];

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** A fresh folder id: a ULID (26 Crockford characters), as the server's space list wants. */
export function newFolderId(): Id {
	const bytes = crypto.getRandomValues(new Uint8Array(10));
	let bits = BigInt(Date.now());
	for (const b of bytes) bits = (bits << 8n) | BigInt(b);
	let id = '';
	for (let i = 25; i >= 0; i--) id += ALPHABET[Number((bits >> BigInt(i * 5)) & 31n)];
	return id;
}

export class Rail {
	entries = $state<RailEntry[]>([]);
	private open = $state<Id | null>(null);

	/** The arrangement to hand to the backend. */
	layout(): RailEntry[] {
		return $state.snapshot(this.entries) as RailEntry[];
	}

	folder(id: Id): Folder | undefined {
		for (const e of this.entries) if ('folder' in e && e.folder.id === id) return e.folder;
	}

	folderOf(c: Id): Folder | undefined {
		for (const e of this.entries) if ('folder' in e && e.folder.communities.includes(c)) return e.folder;
	}

	folderCount(): number {
		return this.entries.filter((e) => 'folder' in e).length;
	}

	openFolder(): Folder | undefined {
		return this.open === null ? undefined : this.folder(this.open);
	}

	/** Takes the arrangement the backend remembers and fits it to the communities the user is
	 * in: unknown ones go, missing ones are added at the end, empty folders vanish. */
	setLayout(layout: RailEntry[], communities: Id[]) {
		this.entries = layout;
		this.sync(communities);
	}

	/** Fits the arrangement to the communities the user is in. */
	sync(communities: Id[]) {
		const seen: Id[] = [];
		const keep = (c: Id) => {
			const ok = communities.includes(c) && !seen.includes(c);
			if (ok) seen.push(c);
			return ok;
		};
		const out: RailEntry[] = [];
		for (const e of this.entries) {
			if ('community' in e) {
				if (keep(e.community)) out.push(e);
			} else {
				e.folder.communities = e.folder.communities.filter(keep);
				if (e.folder.communities.length > 0) out.push(e);
			}
		}
		for (const c of communities) if (!seen.includes(c)) out.push({ community: c });
		this.entries = out;
		this.forgetClosed();
	}

	private forgetClosed() {
		if (!this.openFolder()) this.open = null;
	}

	// -- opening --

	/** Opens the folder, or closes it if it is the open one. */
	toggleOpen(id: Id) {
		if (this.open === id) this.open = null;
		else if (this.folder(id)) this.open = id;
	}

	/** Closes the open folder; returns whether one was open. */
	close(): boolean {
		const was = this.open !== null;
		this.open = null;
		return was;
	}

	// -- changing --

	private position(item: RailItem): number {
		return this.entries.findIndex((e) => {
			if ('community' in item) return 'community' in e ? e.community === item.community : e.folder.communities.includes(item.community);
			return 'folder' in e && e.folder.id === item.folder;
		});
	}

	/** Takes a community out of wherever it is. Folders that become empty are removed. */
	private detach(c: Id) {
		for (const e of this.entries) if ('folder' in e) e.folder.communities = e.folder.communities.filter((x) => x !== c);
		this.entries = this.entries.filter((e) => ('community' in e ? e.community !== c : e.folder.communities.length > 0));
		this.forgetClosed();
	}

	private insert(at: number, entry: RailEntry) {
		this.entries.splice(Math.min(at, this.entries.length), 0, entry);
	}

	/** Makes a folder of `first` and `second` where `first` is. Returns its id. */
	group(first: Id, second: Id): Id | null {
		const known = (c: Id) => this.position({ community: c }) >= 0;
		if (first === second || this.folderCount() >= MAX_FOLDERS || !known(first) || !known(second)) return null;
		const folder: Folder = { id: newFolderId(), name: null, color: null, communities: [first, second] };
		this.detach(second);
		// The folder takes the place of `first`, or comes right after the folder it is in.
		const at = this.position({ community: first });
		if (at < 0) return null;
		const entry = this.entries[at];
		if ('community' in entry) {
			this.entries[at] = { folder };
		} else {
			const alone = entry.folder.communities.length === 1;
			this.detach(first);
			this.insert(alone ? at : at + 1, { folder });
		}
		return folder.id;
	}

	/** A folder of one community. */
	newFolder(c: Id): Id | null {
		if (this.folderCount() >= MAX_FOLDERS) return null;
		const at = this.position({ community: c });
		if (at < 0) return null;
		const wasInFolder = this.folderOf(c) !== undefined;
		this.detach(c);
		const folder: Folder = { id: newFolderId(), name: null, color: null, communities: [c] };
		this.insert(wasInFolder ? at + 1 : at, { folder });
		return folder.id;
	}

	/** Puts a community into a folder, before `before` (or at the end). */
	addToFolder(c: Id, folder: Id, before: Id | null): boolean {
		if (!this.folder(folder) || this.position({ community: c }) < 0) return false;
		if (!this.folder(folder)!.communities.includes(c)) this.detach(c);
		const f = this.folder(folder);
		if (!f) return false;
		// Already inside: only the place changes.
		f.communities = f.communities.filter((x) => x !== c);
		const i = before === null ? -1 : f.communities.indexOf(before);
		f.communities.splice(i < 0 ? f.communities.length : i, 0, c);
		return true;
	}

	/** Takes a community out of its folder; it lands right after the folder. */
	removeFromFolder(c: Id): boolean {
		const folder = this.folderOf(c);
		if (!folder) return false;
		const at = Math.max(this.position({ folder: folder.id }), 0);
		const alone = folder.communities.length === 1;
		this.detach(c);
		this.insert(alone ? at : at + 1, { community: c });
		return true;
	}

	/** Renames a folder; blank or null clears the name. */
	rename(id: Id, name: string | null): boolean {
		const next = (name?.trim().slice(0, MAX_FOLDER_NAME) ?? '') || null;
		const f = this.folder(id);
		if (!f || f.name === next) return false;
		f.name = next;
		return true;
	}

	recolor(id: Id, color: string | null): boolean {
		const f = this.folder(id);
		if (!f || f.color === color) return false;
		f.color = color;
		return true;
	}

	/** Dissolves a folder: its communities take its place in the rail. */
	dissolve(id: Id): boolean {
		const at = this.position({ folder: id });
		if (at < 0) return false;
		const [entry] = this.entries.splice(at, 1);
		if (!('folder' in entry)) return false;
		entry.folder.communities.forEach((c, i) => this.entries.splice(at + i, 0, { community: c }));
		this.forgetClosed();
		return true;
	}

	/** Moves a rail entry (or a community inside its folder) up (-1) or down (1). */
	moveItem(item: RailItem, delta: number): boolean {
		const step = (len: number, at: number): number | null => {
			const to = at + delta;
			return to >= 0 && to < len && to !== at ? to : null;
		};
		if ('community' in item) {
			const folder = this.folderOf(item.community);
			if (folder) {
				const at = folder.communities.indexOf(item.community);
				const to = step(folder.communities.length, at);
				if (to === null) return false;
				[folder.communities[at], folder.communities[to]] = [folder.communities[to], folder.communities[at]];
				return true;
			}
		}
		const at = this.position(item);
		if (at < 0) return false;
		const to = step(this.entries.length, at);
		if (to === null) return false;
		[this.entries[at], this.entries[to]] = [this.entries[to], this.entries[at]];
		return true;
	}

	/** Moves a community out of its folder (if any) to a place of its own in the rail, before
	 * the rail entry `before` (a community outside folders), or at the end. */
	private placeInRail(c: Id, before: Id | null) {
		this.detach(c);
		const i = before === null ? -1 : this.position({ community: before });
		this.insert(i < 0 ? this.entries.length : i, { community: c });
	}

	/** What dropping `dragged` on the empty space of the rail does: a community leaves its
	 * folder and goes last; a folder goes last. False when nothing changes. */
	dropAtEnd(dragged: RailItem): boolean {
		const at = this.position(dragged);
		if (at < 0) return false;
		if ('community' in dragged) {
			if (at + 1 === this.entries.length && !this.folderOf(dragged.community)) return false;
			this.placeInRail(dragged.community, null);
		} else {
			if (at + 1 === this.entries.length) return false;
			this.entries.push(this.entries.splice(at, 1)[0]);
		}
		return true;
	}

	/** What dropping `dragged` onto `target` does:
	 * - a community in a folder onto its own folder: nothing;
	 * - a community in a folder onto a community outside folders: out of the folder, before it;
	 * - a community onto a community in a folder: into that folder, before it;
	 * - a community onto another community: a new folder of both;
	 * - a community onto a folder: into the folder, at the end;
	 * - a folder onto anything in the rail: the folder moves before it. */
	dropOn(dragged: RailItem, target: RailItem): boolean {
		if (JSON.stringify(dragged) === JSON.stringify(target)) return false;
		if ('community' in dragged) {
			const c = dragged.community;
			if ('community' in target) {
				const t = target.community;
				const inT = this.folderOf(t);
				if (this.folderOf(c) && !inT) {
					this.placeInRail(c, t);
					return true;
				}
				if (inT) return this.addToFolder(c, inT.id, t);
				return this.group(t, c) !== null;
			}
			if (this.folder(target.folder)?.communities.includes(c)) return false;
			return this.addToFolder(c, target.folder, null);
		}
		if ('community' in target && this.folderOf(target.community)) return false;
		const from = this.position(dragged);
		let to = this.position(target);
		if (from < 0 || to < 0) return false;
		const [entry] = this.entries.splice(from, 1);
		if (from < to) to -= 1;
		this.entries.splice(to, 0, entry);
		return true;
	}
}
