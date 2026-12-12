// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Roles (harmony-chat §2.3, §2.5), ported from the desktop's `roles.rs` and the `RoleSet`
 * helpers of its `backend.rs`: the Roles tab of the Moderate screen, and the role checklist on a
 * member's profile. The widgets are `RolesTab.svelte` and `ProfileDialog.svelte`. */

import type { Id, RoleInfo, RolePatch, RoleSet } from '../backend/types';

const ADMINISTRATOR = 1n << 31n;

export interface Perm {
	bit: bigint;
	label: string;
	/** One line about what it allows. */
	help: string;
	/** Marked in the list: it hands over control. */
	danger: boolean;
}
export interface PermGroup {
	title: string;
	perms: Perm[];
}

const p = (bit: number, label: string, help: string, danger = false): Perm => ({ bit: 1n << BigInt(bit), label, help, danger });

/** The permissions of spec §2.5.1, in plain words. The voice bits are left out until there is
 * voice; a role keeps whatever bits it has. */
export const GROUPS: PermGroup[] = [
	{ title: 'Everything', perms: [p(31, 'Administrator', 'Can do everything in every channel. Give it to very few people.', true)] },
	{
		title: 'Channels and messages',
		perms: [
			p(0, 'View channels', 'See channels and read what is posted.'),
			p(1, 'Send messages', 'Write messages.'),
			p(2, 'Read message history', 'Read what was posted before they joined.'),
			p(3, 'Add reactions', 'Start new reactions with an emoji.'),
			p(4, 'Attach files', 'Upload files and pictures.'),
			p(5, 'Embed links', 'Show link previews in their messages.'),
			p(6, 'Mention everyone', 'Notify everyone, and roles that are not mentionable.')
		]
	},
	{
		title: 'People',
		perms: [
			p(10, 'Create invites', 'Make invite links.'),
			p(14, 'Change nickname', 'Change their own nickname.'),
			p(15, 'Manage nicknames', "Change other people's nicknames."),
			p(12, 'Kick members', 'Remove people. They can join again.', true),
			p(13, 'Ban members', 'Remove people for good.', true)
		]
	},
	{
		title: 'Moderation',
		perms: [
			p(7, 'Manage messages', "Delete other people's messages. Slow mode does not hold them back."),
			p(16, 'Handle reports', 'See and close reports.'),
			p(17, 'View audit log', 'Read what moderators did.'),
			p(25, 'Pin messages', 'Pin and unpin messages. Moderators who can manage messages can too.')
		]
	},
	{
		title: 'Threads and announcements',
		perms: [
			p(26, 'Create threads', 'Start threads from messages and post in forum channels.'),
			p(27, 'Send messages in threads', 'Write in threads, even where the channel itself is read-only.'),
			p(28, 'Manage threads', "Rename, archive, lock and delete anybody's threads."),
			p(29, 'Post announcements', 'Write in announcement channels.')
		]
	},
	{
		title: 'The community',
		perms: [
			p(8, 'Manage channels', 'Create, edit, order and delete channels.'),
			p(9, 'Manage roles', 'Create and edit roles below their own, and give them out.', true),
			p(11, 'Manage community', 'Change the name, icon and rules, and manage invites.', true),
			p(24, 'Manage emoji and stickers', "Add, rename and delete the community's emoji and stickers.")
		]
	}
];

/** Colours to pick from, besides typing a hex code. */
export const PALETTE: [number, number, number][] = [
	[237, 112, 112],
	[240, 160, 90],
	[230, 200, 90],
	[96, 190, 150],
	[90, 180, 220],
	[110, 140, 235],
	[170, 130, 230],
	[190, 196, 210]
];

export const MAX_NAME = 100;

type Rgb = [number, number, number];

/** A colour typed as hex (`#rrggbb`, `rrggbb` or `#rgb`); empty means no colour. Throws the message to show. */
export function parseColor(input: string): Rgb | null {
	const s = input.trim().replace(/^#+/, '');
	if (!s) return null;
	const bad = () => new Error('Type a colour like #5a8dee, or leave it empty.');
	if (!/^[0-9a-fA-F]+$/.test(s)) throw bad();
	let full: string;
	if (s.length === 3) full = [...s].map((c) => c + c).join('');
	else if (s.length === 6) full = s;
	else throw bad();
	const byte = (i: number) => parseInt(full.slice(i, i + 2), 16);
	return [byte(0), byte(2), byte(4)];
}

/** The hex code of a colour, empty for none. */
export const hexOf = (c: Rgb | null): string => (c ? '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('') : '');

// --- RoleSet helpers (desktop `impl RoleSet`) ----------------------------------------------

/** `@everyone` has the ID of its community. */
export const isEveryone = (s: RoleSet, r: RoleInfo) => r.id === s.community;
/** Only roles below the user's highest role may be touched, unless they own the community. */
export const canEdit = (s: RoleSet, r: RoleInfo) => s.owner || r.position < s.position;
export const canMove = (s: RoleSet, r: RoleInfo) => !isEveryone(s, r) && canEdit(s, r);
/** Members can get any role they may edit, except the implicit `@everyone`. */
export const canAssign = canMove;
/** Only permissions the user holds may be granted. */
export const canGrant = (s: RoleSet, bit: bigint) => s.owner || (s.permissions & (ADMINISTRATOR | bit)) !== 0n;

/** The new positions when `id` moves one place up or down, or `null` if it cannot move there:
 * it is `@everyone`, at the end of the list, or this user may not touch it or the role it trades
 * places with. */
export function moved(s: RoleSet, id: Id, up: boolean): [Id, number][] | null {
	const ordered = s.roles.filter((r) => !isEveryone(s, r));
	const i = ordered.findIndex((r) => r.id === id);
	if (i < 0) return null;
	const j = up ? i - 1 : i + 1;
	const a = ordered[i];
	const b = ordered[j];
	if (!b || !canMove(s, a) || !canMove(s, b)) return null;
	return [
		[a.id, b.position],
		[b.id, a.position]
	];
}

/** A role being edited: what is typed so far. */
export class RoleDraft {
	constructor(
		public name: string,
		public color: string,
		public permissions: bigint,
		public hoist: boolean,
		public mentionable: boolean
	) {}

	static of(r: RoleInfo): RoleDraft {
		return new RoleDraft(r.name, hexOf(r.color), r.permissions, r.hoist, r.mentionable);
	}

	clone(): RoleDraft {
		return new RoleDraft(this.name, this.color, this.permissions, this.hoist, this.mentionable);
	}

	/** What to save, or what is wrong with the draft. */
	patch(): RolePatch | { error: string } {
		const name = this.name.trim();
		if (!name) return { error: 'Give the role a name.' };
		if ([...name].length > MAX_NAME) return { error: `The name can have at most ${MAX_NAME} characters.` };
		try {
			return { name, color: parseColor(this.color), permissions: this.permissions, hoist: this.hoist, mentionable: this.mentionable };
		} catch (e) {
			return { error: (e as Error).message };
		}
	}

	/** Whether saving would change `r`. */
	differs(r: RoleInfo): boolean {
		const p = this.patch();
		if ('error' in p) return true;
		return p.name !== r.name || hexOf(p.color) !== hexOf(r.color) || p.permissions !== r.permissions || p.hoist !== r.hoist || p.mentionable !== r.mentionable;
	}
}

/** The roles a member has after the checklist is saved: the ones chosen among those the user may
 * give, and the ones the member has that the user may not touch. */
export function rolesToSave(s: RoleSet, current: Id[], chosen: Set<Id>): Id[] {
	return s.roles
		.filter((r) => !isEveryone(s, r))
		.filter((r) => (canAssign(s, r) ? chosen.has(r.id) : current.includes(r.id)))
		.map((r) => r.id);
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What the Roles tab calls; `changed` reloads the roles and the community afterwards. */
export interface RolesApi {
	saveRole(id: Id, patch: RolePatch): Promise<void>;
	createRole(name: string): Promise<Id>;
	moveRoles(positions: [Id, number][]): Promise<void>;
	deleteRole(id: Id): Promise<void>;
	changed(): Promise<void>;
}

/** The Roles tab. */
export class RolesTab {
	set = $state.raw<RoleSet>() as RoleSet;
	selected = $state<Id | null>(null);
	/** Edits not saved yet, by role. */
	drafts = $state.raw<Record<Id, RoleDraft>>({});
	newName = $state('');
	/** The role whose deletion waits for a second click. */
	confirmDelete = $state<Id | null>(null);
	busy = $state(false);
	notice = $state<string | null>(null);

	constructor(
		set: RoleSet,
		private api: RolesApi
	) {
		this.set = set;
		this.selected = this.firstEditable(set);
	}

	private firstEditable = (s: RoleSet) => s.roles.find((r) => canEdit(s, r))?.id ?? null;
	private get(id: Id) {
		return this.set.roles.find((r) => r.id === id);
	}

	selectedRole(): RoleInfo | undefined {
		return this.selected ? this.get(this.selected) : undefined;
	}
	/** The draft of a role, or the role as it is. */
	draftOf(r: RoleInfo): RoleDraft {
		return this.drafts[r.id]?.clone() ?? RoleDraft.of(r);
	}
	/** Whether the role has edits that differ from what is saved. */
	dirty(r: RoleInfo): boolean {
		return !!this.drafts[r.id]?.differs(r);
	}

	/** The roles came (again): drafts of roles that are gone are dropped, the selection is kept. */
	loaded(set: RoleSet) {
		const drafts: Record<Id, RoleDraft> = {};
		for (const [id, d] of Object.entries(this.drafts)) if (set.roles.some((r) => r.id === id)) drafts[id] = d;
		this.drafts = drafts;
		if (!this.selected || !set.roles.some((r) => r.id === this.selected)) this.selected = this.firstEditable(set);
		if (this.confirmDelete && !set.roles.some((r) => r.id === this.confirmDelete)) this.confirmDelete = null;
		this.set = set;
	}

	select(id: Id) {
		if (!this.get(id)) return;
		this.selected = id;
		this.confirmDelete = null;
	}

	/** Roles the user may not touch, and a busy tab, take no edits. */
	private edit(f: (d: RoleDraft, r: RoleInfo) => void) {
		if (this.busy) return;
		const r = this.selectedRole();
		if (!r || !canEdit(this.set, r)) return;
		const d = this.draftOf(r);
		f(d, r);
		const drafts = { ...this.drafts };
		const o = RoleDraft.of(r);
		const same = d.name === o.name && d.color === o.color && d.permissions === o.permissions && d.hoist === o.hoist && d.mentionable === o.mentionable;
		if (same) delete drafts[r.id];
		else drafts[r.id] = d;
		this.drafts = drafts;
	}

	setName(n: string) {
		this.edit((d, r) => {
			if (!isEveryone(this.set, r)) d.name = n;
		});
	}
	setColor(c: string) {
		this.edit((d) => (d.color = c));
	}
	setPalette(rgb: Rgb) {
		this.edit((d) => (d.color = hexOf(rgb)));
	}
	setPerm(bit: bigint, on: boolean) {
		this.edit((d) => {
			if (!on) d.permissions &= ~bit;
			else if (canGrant(this.set, bit)) d.permissions |= bit;
		});
	}
	setHoist(v: boolean) {
		this.edit((d) => (d.hoist = v));
	}
	setMentionable(v: boolean) {
		this.edit((d) => (d.mentionable = v));
	}

	discard() {
		if (!this.selected) return;
		const drafts = { ...this.drafts };
		delete drafts[this.selected];
		this.drafts = drafts;
		this.notice = null;
	}

	/** Runs a change on the host, then reloads. */
	private async run(call: () => Promise<void>, ok: string | null, after?: () => void) {
		this.busy = true;
		this.notice = null;
		try {
			await call();
			after?.();
			if (ok) this.notice = ok;
			await this.api.changed();
		} catch (e) {
			this.notice = message(e);
		} finally {
			this.busy = false;
		}
	}

	async save() {
		const r = this.selectedRole();
		if (!r || this.busy || !canEdit(this.set, r) || !this.dirty(r)) return;
		const patch = this.draftOf(r).patch();
		if ('error' in patch) {
			this.notice = patch.error;
			return;
		}
		await this.run(
			() => this.api.saveRole(r.id, patch),
			'Saved.',
			() => {
				const drafts = { ...this.drafts };
				delete drafts[r.id];
				this.drafts = drafts;
			}
		);
	}

	async create() {
		if (this.busy) return;
		const name = this.newName.trim();
		if (!name) {
			this.notice = 'Give the new role a name.';
			return;
		}
		await this.run(
			async () => {
				const id = await this.api.createRole(name);
				this.newName = '';
				this.selected = id;
			},
			'Role made. Choose what it allows, then save.'
		);
	}

	async move(id: Id, up: boolean) {
		const positions = moved(this.set, id, up);
		if (!positions || this.busy) return;
		await this.run(() => this.api.moveRoles(positions), null);
	}

	askDelete() {
		const r = this.selectedRole();
		if (r && canMove(this.set, r)) this.confirmDelete = r.id;
	}
	cancelDelete() {
		this.confirmDelete = null;
	}
	async delete() {
		const id = this.confirmDelete;
		if (!id || this.selected !== id || this.busy) return;
		await this.run(
			() => this.api.deleteRole(id),
			'Role deleted.',
			() => {
				const drafts = { ...this.drafts };
				delete drafts[id];
				this.drafts = drafts;
				this.confirmDelete = null;
			}
		);
	}
}

/** The role checklist on a member's profile. */
export class MemberRoles {
	/** `null` while loading. */
	set = $state.raw<RoleSet | null>(null);
	chosen = $state(new Set<Id>());
	busy = $state(false);
	/** The member's highest role is at or above the user's own: nothing to change. */
	locked = $state(false);
	note = $state<string | null>(null);
	/** Saved: the profile reloads and the checklist closes. */
	done = $state(false);

	/**
	 * @param current the roles the member has now, without `@everyone`
	 * @param highest the position of their highest role
	 */
	constructor(
		readonly current: Id[],
		private highest: number,
		private save_: (roles: Id[]) => Promise<void>
	) {}

	loaded(set: RoleSet) {
		this.chosen = new Set(set.roles.filter((r) => canAssign(set, r) && this.current.includes(r.id)).map((r) => r.id));
		this.locked = !set.owner && this.highest >= set.position;
		this.note = this.locked
			? "Their highest role is at or above yours, so you can't change their roles."
			: !set.roles.some((r) => canAssign(set, r))
				? 'There are no roles you can give.'
				: null;
		this.set = set;
	}

	toggle(id: Id, on: boolean) {
		const r = this.set?.roles.find((x) => x.id === id);
		if (!this.set || !r || this.locked || this.busy || !canAssign(this.set, r)) return;
		const next = new Set(this.chosen);
		if (on) next.add(id);
		else next.delete(id);
		this.chosen = next;
	}

	async save() {
		if (!this.set || this.locked || this.busy) return;
		this.busy = true;
		this.note = null;
		try {
			await this.save_(rolesToSave(this.set, this.current, this.chosen));
			this.done = true;
		} catch (e) {
			this.note = message(e);
		} finally {
			this.busy = false;
		}
	}
}
