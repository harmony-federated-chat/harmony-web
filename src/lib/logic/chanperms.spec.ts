// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `chanperms.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import type { ChannelPerms, Overwrite } from '../backend/types';
import {
	ChanPermsEditor,
	VIEW_CHANNEL,
	canView,
	isPrivate,
	memberViewers,
	setCanView,
	setPrivate,
	setTri,
	subjects,
	tri
} from './chanperms.svelte';

const SEND = 1n << 1n;
const EVERYONE = 'C1';
const ow = (kind: 'role' | 'member', id: string, allow: bigint, deny: bigint): Overwrite => ({ kind, id, allow, deny });
const own = (overwrites: Overwrite[]): ChannelPerms => ({ overwrites, inherit: false, hasParent: false, parentName: '', parent: [] });

function editor(perms: ChannelPerms) {
	const e = new ChanPermsEditor(EVERYONE, 'ch', 'secret', false, [['R1', 'Mods']], [['bob@x.org', 'Bob']]);
	e.load(perms);
	return e;
}

describe('chanperms', () => {
	it('takes a permission through allow, deny and inherit', () => {
		let l: Overwrite[] = [];
		expect(tri(l, 'role', 'R1', SEND)).toBe('inherit');
		l = setTri(l, 'role', 'R1', SEND, 'allow');
		expect(l).toEqual([ow('role', 'R1', SEND, 0n)]);
		l = setTri(l, 'role', 'R1', SEND, 'deny');
		expect(l).toEqual([ow('role', 'R1', 0n, SEND)]);
		expect(tri(l, 'role', 'R1', SEND)).toBe('deny');
		l = setTri(l, 'role', 'R1', SEND, 'inherit');
		expect(l).toEqual([]);
	});

	it('leaves other bits and other subjects alone', () => {
		let l = [ow('role', 'R1', SEND | 1n, 0n), ow('member', 'R1', 0n, SEND)];
		l = setTri(l, 'role', 'R1', SEND, 'deny');
		expect(l[0]).toEqual(ow('role', 'R1', 1n, SEND));
		expect(l[1]).toEqual(ow('member', 'R1', 0n, SEND));
	});

	it('never writes bits outside the channel scope', () => {
		expect(setTri([], 'role', 'R1', 1n << 31n, 'allow')).toEqual([]);
	});

	it('denies view to everyone for private and keeps the roles let in', () => {
		let l = setCanView([], 'role', 'R1', true);
		expect(isPrivate(l, EVERYONE)).toBe(false);
		l = setPrivate(l, EVERYONE, true);
		expect(isPrivate(l, EVERYONE)).toBe(true);
		expect(canView(l, 'role', 'R1')).toBe(true);
		l = setPrivate(l, EVERYONE, false);
		expect(isPrivate(l, EVERYONE)).toBe(false);
		expect(canView(l, 'role', 'R1')).toBe(true);
		expect(l.length).toBe(1);
	});

	it('replaces an allow for everyone when private', () => {
		const l = setPrivate([ow('role', EVERYONE, VIEW_CHANNEL | SEND, 0n)], EVERYONE, true);
		expect(l).toEqual([ow('role', EVERYONE, SEND, VIEW_CHANNEL)]);
	});

	it('lets members in and lists them', () => {
		let l = setCanView([], 'member', 'bob@x.org', true);
		l = setCanView(l, 'role', 'R1', true);
		expect(memberViewers(l)).toEqual(['bob@x.org']);
		l = setCanView(l, 'member', 'bob@x.org', false);
		expect(memberViewers(l)).toEqual([]);
		expect(subjects(l)).toEqual([['role', 'R1']]);
	});

	it('makes a private channel for a role in the editor', () => {
		const e = editor(own([]));
		expect(e.patch()).toBeNull();
		e.setPrivate(true);
		e.setRoleView('R1', true);
		expect(e.private).toBe(true);
		const p = e.patch()!;
		expect(p.inherit).toBeUndefined();
		expect(isPrivate(p.overwrites!, EVERYONE) && canView(p.overwrites!, 'role', 'R1')).toBe(true);
		// Undoing it by hand is no change.
		e.setRoleView('R1', false);
		e.setPrivate(false);
		expect(e.patch()).toBeNull();
	});

	it("shows a synced channel's category overwrites", () => {
		const parent = [ow('role', EVERYONE, 0n, VIEW_CHANNEL)];
		const e = editor({ ...own([]), inherit: true, hasParent: true, parent });
		expect(e.synced && e.private).toBe(true);
		expect(e.patch()).toBeNull();
	});

	it('unsyncs a synced channel on edit and keeps the category overwrites', () => {
		const parent = [ow('role', EVERYONE, 0n, VIEW_CHANNEL)];
		const e = editor({ ...own([]), inherit: true, hasParent: true, parent });
		e.setRoleView('R1', true);
		expect(e.synced).toBe(false);
		expect(e.private).toBe(true);
		const p = e.patch()!;
		expect(p.inherit).toBe(false);
		expect(canView(p.overwrites!, 'role', 'R1') && isPrivate(p.overwrites!, EVERYONE)).toBe(true);
		// Syncing again drops the changes.
		e.setSynced(true);
		expect(e.patch()).toBeNull();
	});

	it('syncs only a channel in a category', () => {
		const a = editor(own([]));
		a.setSynced(true);
		expect(a.synced).toBe(false);
		const b = editor({ ...own([]), hasParent: true });
		b.setSynced(true);
		expect(b.patch()!.inherit).toBe(true);
	});

	it('edits nothing before the channel loaded', () => {
		const e = new ChanPermsEditor(EVERYONE, 'c', 'c', false, [], []);
		e.setPrivate(true);
		expect(e.patch()).toBeNull();
		expect(e.private).toBe(false);
	});

	it('removes all overwrites of a cleared subject', () => {
		const e = editor(own([ow('role', 'R1', SEND, VIEW_CHANNEL << 2n)]));
		e.clear('role', 'R1');
		expect(e.patch()!.overwrites).toEqual([]);
	});

	it('filters members by name in the picker', () => {
		const e = editor(own([]));
		expect(e.matchingMembers().length).toBe(1);
		e.filter = 'zz';
		expect(e.matchingMembers()).toEqual([]);
		e.filter = 'BO';
		expect(e.matchingMembers().length).toBe(1);
	});

	it('names roles, members and everyone', () => {
		const e = editor(own([]));
		expect(e.label('role', EVERYONE)).toBe('@everyone');
		expect(e.label('role', 'R1')).toBe('Mods');
		expect(e.label('member', 'bob@x.org')).toBe('Bob');
		expect(e.label('member', 'zed@x.org')).toBe('zed@x.org');
	});
});
