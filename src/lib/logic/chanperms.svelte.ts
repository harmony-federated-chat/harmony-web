// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Channel permission overwrites (harmony-chat §2.5.3) as the Permissions dialog edits them,
 * ported from the desktop's `chanperms.rs`: the "private channel" switch, who can see the
 * channel, and the allow / inherit / deny choice per permission. The dialog is
 * `ChanPermsDialog.svelte`. */

import type { ChannelPerms, Overwrite } from '../backend/types';

/** The permission that lets someone see a channel and be in its MLS group (spec §2.5.1). */
export const VIEW_CHANNEL = 1n;
/** Bits that make sense in an overwrite (spec §2.5.1: scope "channel"), as the host accepts them. */
export const CHANNEL_SCOPE = 0x7ffn | (0x3fn << 18n) | (1n << 25n);

export type Kind = 'role' | 'member';
/** The three states of one permission in one overwrite. */
export type Tri = 'allow' | 'inherit' | 'deny';
export type Pick = 'viewer' | 'subject';
export interface Patch {
	overwrites?: Overwrite[];
	inherit?: boolean;
}

const find = (list: Overwrite[], kind: Kind, id: string) => list.find((o) => o.kind === kind && o.id === id);

/** The state of one permission for a role or member. */
export function tri(list: Overwrite[], kind: Kind, id: string, bit: bigint): Tri {
	const o = find(list, kind, id);
	if (o && (o.allow & bit) !== 0n) return 'allow';
	if (o && (o.deny & bit) !== 0n) return 'deny';
	return 'inherit';
}

/** The list with one permission set for a role or member. An overwrite that ends up empty is removed. */
export function setTri(list: Overwrite[], kind: Kind, id: string, bit: bigint, to: Tri): Overwrite[] {
	const b = bit & CHANNEL_SCOPE;
	const out = list.map((o) => ({ ...o }));
	let o = out.find((x) => x.kind === kind && x.id === id);
	if (!o) {
		o = { kind, id, allow: 0n, deny: 0n };
		out.push(o);
	}
	o.allow &= ~b;
	o.deny &= ~b;
	if (to === 'allow') o.allow |= b;
	if (to === 'deny') o.deny |= b;
	return o.allow === 0n && o.deny === 0n ? out.filter((x) => x !== o) : out;
}

/** Whether `@everyone` (whose role ID is the community's) is denied the channel. */
export const isPrivate = (list: Overwrite[], everyone: string) => tri(list, 'role', everyone, VIEW_CHANNEL) === 'deny';

/** Makes the channel private or public again. The roles and members that were let in stay in the list. */
export const setPrivate = (list: Overwrite[], everyone: string, on: boolean) =>
	setTri(list, 'role', everyone, VIEW_CHANNEL, on ? 'deny' : 'inherit');

/** Whether a role or member is let in explicitly. */
export const canView = (list: Overwrite[], kind: Kind, id: string) => tri(list, kind, id, VIEW_CHANNEL) === 'allow';

export const setCanView = (list: Overwrite[], kind: Kind, id: string, on: boolean) =>
	setTri(list, kind, id, VIEW_CHANNEL, on ? 'allow' : 'inherit');

/** The members let in one by one. */
export const memberViewers = (list: Overwrite[]) =>
	list.filter((o) => o.kind === 'member' && (o.allow & VIEW_CHANNEL) !== 0n).map((o) => o.id);

/** The roles and members that have an overwrite, roles first. */
export const subjects = (list: Overwrite[]): [Kind, string][] =>
	list
		.map((o): [Kind, string] => [o.kind, o.id])
		.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] === 'role' ? -1 : 1));

const sameList = (a: Overwrite[], b: Overwrite[]) =>
	a.length === b.length && a.every((o, i) => o.kind === b[i].kind && o.id === b[i].id && o.allow === b[i].allow && o.deny === b[i].deny);

/** The state of the Permissions dialog. */
export class ChanPermsEditor {
	/** `null` while loading. */
	loaded = $state<ChannelPerms | null>(null);
	list = $state<Overwrite[]>([]);
	inherit = $state(false);
	advanced = $state(false);
	/** The role or member whose permissions the advanced part shows. */
	subject = $state<[Kind, string] | null>(null);
	/** The member picker is open, for letting someone in or for the advanced part. */
	picking = $state<Pick | null>(null);
	filter = $state('');
	busy = $state(false);
	error = $state<string | null>(null);

	/**
	 * @param everyone `@everyone`'s role ID (the community's)
	 * @param roles the roles that can be let in, as [id, name], without `@everyone`
	 * @param members the members that can be picked, as [fid, name]
	 */
	constructor(
		readonly everyone: string,
		readonly id: string,
		readonly name: string,
		readonly category: boolean,
		readonly roles: [string, string][],
		readonly members: [string, string][]
	) {}

	load(perms: ChannelPerms) {
		this.list = perms.overwrites.map((o) => ({ ...o }));
		this.inherit = perms.inherit && perms.hasParent;
		this.loaded = perms;
	}

	/** The channel uses its category's overwrites. */
	get synced() {
		return this.inherit;
	}

	/** The overwrites in force: the category's while synced. */
	get effective(): Overwrite[] {
		return this.loaded && this.inherit ? this.loaded.parent : this.list;
	}

	/** Turns the sync with the category on or off. Turning it off keeps what the category had as
	 * the channel's own overwrites, so nothing changes until something is edited. */
	setSynced(on: boolean) {
		const p = this.loaded;
		if (!p || !p.hasParent || on === this.inherit) return;
		this.list = (on ? p.overwrites : p.parent).map((o) => ({ ...o }));
		this.inherit = on;
	}

	/** Edits the overwrites; a synced channel stops being synced first. */
	edit(f: (list: Overwrite[]) => Overwrite[]) {
		if (!this.loaded) return;
		this.setSynced(false);
		this.list = f(this.list);
	}

	get private() {
		return isPrivate(this.effective, this.everyone);
	}
	setPrivate(on: boolean) {
		this.edit((l) => setPrivate(l, this.everyone, on));
	}
	setRoleView(role: string, on: boolean) {
		this.edit((l) => setCanView(l, 'role', role, on));
	}
	setMemberView(fid: string, on: boolean) {
		this.edit((l) => setCanView(l, 'member', fid, on));
	}
	setPerm(kind: Kind, id: string, bit: bigint, to: Tri) {
		this.edit((l) => setTri(l, kind, id, bit, to));
	}
	/** Removes every overwrite of a role or member. */
	clear(kind: Kind, id: string) {
		this.edit((l) => l.filter((o) => !(o.kind === kind && o.id === id)));
	}

	/** The members matching the filter, for the picker. */
	matchingMembers(): [string, string][] {
		const q = this.filter.trim().toLowerCase();
		return this.members.filter(([f, n]) => !q || n.toLowerCase().includes(q) || f.includes(q)).slice(0, 8);
	}

	/** What the host gets; `null` when nothing changed. */
	patch(): Patch | null {
		const p = this.loaded;
		if (!p) return null;
		const patch: Patch = {};
		if (!this.inherit && !sameList(this.list, p.overwrites)) patch.overwrites = this.list;
		if (p.hasParent && this.inherit !== p.inherit) patch.inherit = this.inherit;
		return patch.overwrites || patch.inherit !== undefined ? patch : null;
	}

	/** The name shown for a role or member. */
	label(kind: Kind, id: string): string {
		if (kind === 'role' && id === this.everyone) return '@everyone';
		return (kind === 'role' ? this.roles : this.members).find(([i]) => i === id)?.[1] ?? id;
	}
}
