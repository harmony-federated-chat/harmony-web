// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The tests of the desktop's `usermenu.rs`, ported.
import { describe, expect, it } from 'vitest';
import { NO_PERMS } from './moderation';
import { TIMEOUTS, confirmWords, itemLabel, items, subjectOf, type Subject } from './usermenu';

const subject = (perms: Partial<typeof NO_PERMS>, myRank: number, theirRank: number): Subject => ({
	isMe: false,
	inCommunity: true,
	perms: { ...NO_PERMS, ...perms },
	myRank,
	theirRank,
	theirOwner: false
});
const modPerms = { kick: true, ban: true, manageRoles: true };
const hasMod = (v: ReturnType<typeof items>) => v.some((i) => i.kind === 'roles' || i.kind === 'timeout' || i.kind === 'kick' || i.kind === 'ban');
const kinds = (v: ReturnType<typeof items>) => v.map((i) => i.kind);

describe('the user menu', () => {
	it('gives everybody profile, message, mention and block', () => {
		expect(kinds(items(subject({}, 0, 0)))).toEqual(['profile', 'message', 'mention', 'block']);
		const blocked = items({ ...subject({}, 0, 0), blocked: true });
		expect(kinds(blocked)).toEqual(['profile', 'message', 'mention', 'unblock']);
		expect(blocked.map(itemLabel).at(-1)).toBe('Unblock');
	});

	it('gives a moderator the actions their permissions allow', () => {
		const v = kinds(items(subject(modPerms, 5, 1)));
		expect(v).toContain('roles');
		expect(v).toContain('kick');
		expect(v).toContain('ban');
		expect(v.filter((k) => k === 'timeout')).toHaveLength(TIMEOUTS.length);
		const kickOnly = kinds(items(subject({ kick: true }, 5, 1)));
		expect(kickOnly).toContain('kick');
		expect(kickOnly).not.toContain('ban');
		expect(kickOnly).not.toContain('roles');
		const banOnly = kinds(items(subject({ ban: true }, 5, 1)));
		expect(banOnly).toContain('ban');
		expect(banOnly).not.toContain('kick');
		expect(banOnly).not.toContain('timeout');
	});

	it('is not for acting on yourself, the owner or people at or above you', () => {
		expect(kinds(items({ ...subject(modPerms, 5, 1), isMe: true }))).toEqual(['profile']);
		expect(hasMod(items({ ...subject(modPerms, 5, 1), theirOwner: true }))).toBe(false);
		expect(hasMod(items(subject(modPerms, 5, 5)))).toBe(false);
		expect(hasMod(items(subject(modPerms, 5, 7)))).toBe(false);
	});

	it('lets the owner act on everybody but themselves, and not in a DM', () => {
		const owner = { ...modPerms, owner: true };
		expect(hasMod(items(subject(owner, 0, 9)))).toBe(true);
		expect(hasMod(items({ ...subject(owner, 0, 0), inCommunity: false }))).toBe(false);
		expect(hasMod(items({ ...subject(owner, 0, 0), isMe: true }))).toBe(false);
	});

	it('reads ranks and the owner from the community', () => {
		const roles = [
			{ id: 'mod', name: 'mod', position: 5, hoist: false },
			{ id: 'low', name: 'low', position: 1, hoist: false },
			{ id: 'high', name: 'high', position: 7, hoist: false },
			{ id: 'own', name: 'own', position: 9, hoist: false }
		];
		const members = [
			{ userId: 'me', roleIds: ['mod'] },
			{ userId: 'ada', roleIds: ['low'] },
			{ userId: 'bob', roleIds: ['high'] },
			{ userId: 'eve', roleIds: ['own'] },
			{ userId: 'zed', roleIds: [] }
		];
		const who = (u: string) =>
			kinds(
				items(
					subjectOf({
						me: 'me',
						user: u,
						owner: 'eve',
						roles,
						members,
						perms: { ...NO_PERMS, ...modPerms }
					})
				)
			);
		expect(who('ada')).toContain('kick');
		expect(who('zed')).toContain('kick');
		expect(who('bob')).not.toContain('kick');
		expect(who('eve')).not.toContain('kick');
		expect(who('me')).not.toContain('kick');
	});

	it('words the confirmations as the desktop does', () => {
		expect(confirmWords({ kind: 'kick', name: 'Ada' })).toEqual({
			title: 'Kick Ada?',
			button: 'Kick',
			body: 'They leave the community and can join again with an invite.'
		});
		expect(confirmWords({ kind: 'ban', name: 'Ada' }).title).toBe('Ban Ada?');
		expect(confirmWords({ kind: 'timeout', name: 'Ada', seconds: 3600 })).toEqual({
			title: 'Time Ada out for 1 hour?',
			button: 'Time out',
			body: 'They can read but not write, react or join voice until it ends.'
		});
	});
});

describe('the menu on somebody of another server', () => {
	const subject = { isMe: false, inCommunity: false, perms: NO_PERMS, myRank: 0, theirRank: 0, theirOwner: false };
	it('offers to report the server', () => {
		expect(items({ ...subject, foreign: true }).map(itemLabel)).toContain('Report this server');
		expect(items(subject).map(itemLabel)).not.toContain('Report this server');
	});
});
