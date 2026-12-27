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

/** What the pointer is over while something is dragged in the rail: above the first item,
 * below the last, an icon (`at` is the height in it, 0 its top and 1 its bottom), or the head
 * or the space below of the open folder's list. */
export type Target =
	| { top: true }
	| { end: true }
	| { item: RailItem; at: number }
	| { folderTop: Id }
	| { folderEnd: Id };

/** Where a drop lands: before `before` (or last) in the rail or in `folder`, a new folder with
 * a community, last into a folder, or nowhere because nothing would change. There is one way
 * to say each place, so what is drawn for it is what the drop does. */
export type Place = { nothing: true } | { folder: Id | null; before: RailItem | null } | { group: Id } | { into: Id };

const NOTHING: Place = { nothing: true };

export const sameItem = (a: RailItem, b: RailItem): boolean =>
	'community' in a ? 'community' in b && a.community === b.community : 'folder' in b && a.folder === b.folder;

const itemOf = (e: RailEntry): RailItem => ('community' in e ? { community: e.community } : { folder: e.folder.id });

/** The side of a slot the line for `place` is drawn at, if any; `folder` is the list the slot
 * is in and `last` whether it ends that list. */
export function lineAt(place: Place, item: RailItem, folder: Id | null, last: boolean): 'above' | 'below' | null {
	if (!('before' in place) || place.folder !== folder) return null;
	if (place.before) return sameItem(place.before, item) ? 'above' : null;
	return last ? 'below' : null;
}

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

	/** The folder's name; one without is numbered by its place among the folders. */
	title(id: Id): string {
		const folders = this.entries.flatMap((e) => ('folder' in e ? [e.folder] : []));
		const n = folders.findIndex((f) => f.id === id);
		return folders[n]?.name ?? `Folder ${Math.max(n, 0) + 1}`;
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

	/** The folder the item is in, null for the rail itself, undefined when it is in neither. */
	listOf(item: RailItem): Id | null | undefined {
		if (this.position(item) < 0) return undefined;
		return 'community' in item ? (this.folderOf(item.community)?.id ?? null) : null;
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

	/** Where `dragged` would land if it were let go over `target`. */
	place(dragged: RailItem, target: Target): Place {
		const place = this.aim(dragged, target);
		return this.arranged(dragged, place) ? place : NOTHING;
	}

	/** Does what `place` answered; false when nothing changes. */
	dropTo(dragged: RailItem, place: Place): boolean {
		const entries = this.arranged(dragged, place);
		if (!entries) return false;
		this.entries = entries;
		this.forgetClosed();
		return true;
	}

	/** Moves an item first in the rail, or a community in a folder first in that folder. */
	moveToTop(item: RailItem): boolean {
		const folder = 'community' in item ? (this.folderOf(item.community)?.id ?? null) : null;
		return this.dropTo(item, { folder, before: this.nth(folder, 0) });
	}

	/** The `n`th item of the rail, or of a folder. */
	private nth(folder: Id | null, n: number): RailItem | null {
		if (folder !== null) {
			const c = this.folder(folder)?.communities[n];
			return c === undefined ? null : { community: c };
		}
		const e = this.entries[n];
		return e ? itemOf(e) : null;
	}

	/** The place the pointer means, whether or not a drop there would change anything. */
	private aim(dragged: RailItem, target: Target): Place {
		const loose = (n: number): Place => ({ folder: null, before: this.nth(null, n) });
		const community = 'community' in dragged;
		if ('top' in target) return loose(0);
		if ('end' in target) return loose(this.entries.length);
		if (!('item' in target)) {
			const folder = 'folderTop' in target ? target.folderTop : target.folderEnd;
			if (!community || !this.folder(folder)) return NOTHING;
			return { folder, before: 'folderTop' in target ? this.nth(folder, 0) : null };
		}
		const { item, at } = target;
		if (sameItem(item, dragged)) return NOTHING;
		const upper = at <= 0.5;
		const inside = 'community' in item ? this.folderOf(item.community) : undefined;
		if (inside && 'community' in item) {
			if (!community) return NOTHING;
			const n = inside.communities.indexOf(item.community);
			return { folder: inside.id, before: this.nth(inside.id, upper ? n : n + 1) };
		}
		const n = this.position(item);
		if (n < 0) return NOTHING;
		if (!community) return loose(upper ? n : n + 1);
		if (at < 0.25) return loose(n);
		if (at > 0.75) return loose(n + 1);
		return 'community' in item ? { group: item.community } : { into: item.folder };
	}

	/** The arrangement after a drop, or null when it would be the same. */
	private arranged(dragged: RailItem, place: Place): RailEntry[] | null {
		const from = this.position(dragged);
		if (from < 0 || 'nothing' in place) return null;
		const was = this.layout();
		let out = this.layout();
		const takeOut = (c: Id) => {
			for (const e of out) if ('folder' in e) e.folder.communities = e.folder.communities.filter((x) => x !== c);
			out = out.filter((e) => ('community' in e ? e.community !== c : e.folder.communities.length > 0));
		};
		const folderIn = (id: Id) => out.flatMap((e) => ('folder' in e && e.folder.id === id ? [e.folder] : []))[0];
		if ('group' in place) {
			if (!('community' in dragged) || dragged.community === place.group || this.folderCount() >= MAX_FOLDERS) return null;
			takeOut(dragged.community);
			const at = out.findIndex((e) => 'community' in e && e.community === place.group);
			if (at < 0) return null;
			out[at] = { folder: { id: newFolderId(), name: null, color: null, communities: [place.group, dragged.community] } };
		} else if ('into' in place) {
			if (!('community' in dragged) || !this.folder(place.into) || this.folder(place.into)!.communities.includes(dragged.community)) return null;
			takeOut(dragged.community);
			folderIn(place.into).communities.push(dragged.community);
		} else if (place.folder !== null) {
			const inside = this.folder(place.folder)?.communities;
			const before = place.before;
			if (!('community' in dragged) || !inside || (before && !('community' in before))) return null;
			let at = before ? inside.indexOf(before.community) : inside.length;
			if (at < 0) return null;
			const c = dragged.community;
			const had = inside.indexOf(c);
			if (had >= 0) {
				folderIn(place.folder).communities.splice(had, 1);
				if (had < at) at -= 1;
			} else {
				takeOut(c);
			}
			folderIn(place.folder).communities.splice(at, 0, c);
		} else {
			const before = place.before;
			let at = before ? this.entries.findIndex((e) => sameItem(itemOf(e), before)) : this.entries.length;
			if (at < 0) return null;
			if ('community' in dragged) {
				const e = this.entries[from];
				const gone = 'community' in e || e.folder.communities.length === 1;
				takeOut(dragged.community);
				if (gone && from < at) at -= 1;
				out.splice(at, 0, { community: dragged.community });
			} else {
				if (from < at) at -= 1;
				out.splice(at, 0, ...out.splice(from, 1));
			}
		}
		return JSON.stringify(out) === JSON.stringify(was) ? null : out;
	}
}
