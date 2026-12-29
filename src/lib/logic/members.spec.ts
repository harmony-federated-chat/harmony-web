// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { groupMembers, hueFor, initials, nameColor } from './members';
import type { Member, Role, User } from '../backend/types';

const u = (id: string, displayName: string, presence: User['presence']): User => ({
	id,
	handle: id + '@x',
	displayName,
	presence
});
const roles: Role[] = [
	{ id: 'admin', name: 'Admin', position: 0, hoist: true },
	{ id: 'mod', name: 'Moderator', position: 1, hoist: true },
	{ id: 'member', name: 'Member', position: 2, hoist: false }
];

describe('groupMembers', () => {
	const users = Object.fromEntries(
		[u('a', 'Zed', 'online'), u('b', 'Amy', 'online'), u('c', 'Bob', 'offline'), u('d', 'Cat', 'idle'), u('e', 'Dan', 'offline')].map((x) => [x.id, x])
	);
	const members: Member[] = [
		{ userId: 'a', roleIds: ['admin'] },
		{ userId: 'b', roleIds: ['member'] },
		{ userId: 'c', roleIds: ['mod'] },
		{ userId: 'd', roleIds: ['member'] },
		{ userId: 'e', roleIds: ['member'] }
	];

	it('lists online members of hoisted roles first, then Online and Offline', () => {
		const groups = groupMembers(roles, members, users);
		expect(groups.map((g) => [g.title, g.users.map((x) => x.displayName)])).toEqual([
			['Admin', ['Zed']],
			['Online', ['Amy', 'Cat']],
			['Offline', ['Bob', 'Dan']]
		]);
	});

	it('sorts by the name shown, not by the account name', () => {
		const shown: Record<string, string> = { a: 'Zed', b: 'Night Owl', c: 'Bob', d: 'Cat', e: 'Dan' };
		const groups = groupMembers(roles, members, users, (id) => shown[id]);
		expect(groups[1].users.map((x) => x.id)).toEqual(['d', 'b']);
	});

	it('omits empty groups and unknown users', () => {
		const groups = groupMembers(roles, [{ userId: 'zz', roleIds: [] }], users);
		expect(groups).toEqual([]);
	});
});

describe('initials', () => {
	it('uses up to two letters', () => {
		expect(initials('Ada Lindqvist')).toBe('AL');
		expect(initials('cy')).toBe('C');
		expect(initials('  ')).toBe('?');
	});
});

// The same vectors are in the desktop's `theme.rs`: the same person has the same colour in both apps.
describe('hueFor', () => {
	it('gives the colours the desktop gives', () => {
		const vectors = { 'alice@chat.example': 284, 'zoë@bücher.example': 210, '🦊fox@chat.example': 131, 'persona:work': 55 };
		for (const [seed, hue] of Object.entries(vectors)) expect(hueFor(seed), seed).toBe(hue);
	});
});

describe('nameColor', () => {
	const colored: Role[] = [
		{ id: 'low', name: 'Low', position: 2, hoist: false, color: '#0000ff' },
		{ id: 'high', name: 'High', position: 1, hoist: false, color: '#ff0000' },
		{ id: 'top', name: 'Top', position: 0, hoist: true }
	];
	const members: Member[] = [
		{ userId: 'a', roleIds: ['low', 'high', 'top'] },
		{ userId: 'b', roleIds: ['top'] }
	];

	it('is that of the highest role that has a colour', () => {
		expect(nameColor(colored, members, 'a')).toBe('#ff0000');
	});

	it('is none without a coloured role, or for somebody who is no member', () => {
		expect(nameColor(colored, members, 'b')).toBeUndefined();
		expect(nameColor(colored, members, 'c')).toBeUndefined();
	});
});
