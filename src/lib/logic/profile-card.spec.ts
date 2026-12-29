// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { cardActions, cardFacts, roleChips, ROLE_LIMIT } from './profile-card';
import type { ProfileView, Role, RoleSet } from '../backend/types';

describe('cardActions', () => {
	const kinds = (a: ReturnType<typeof cardActions>) => [a.main, ...a.menu.map((m) => m.kind)];

	it("has Edit profile as the button on one's own card, the status in the menu", () => {
		expect(kinds(cardActions({ mine: true, blocked: false, hasStatus: false }))).toEqual(['edit', 'status']);
		expect(cardActions({ mine: true, blocked: false, hasStatus: false }).menu[0].label).toBe('Set status');
		expect(cardActions({ mine: true, blocked: false, hasStatus: true }).menu[0].label).toBe('Change status');
	});

	it("has Message on somebody else's, Block last and in the danger colour", () => {
		const a = cardActions({ mine: false, blocked: false, hasStatus: true });
		expect(kinds(a)).toEqual(['message', 'block']);
		expect(a.menu.at(-1)).toMatchObject({ kind: 'block', danger: true });
	});

	it("can report the server of somebody from another one, blocked or not", () => {
		expect(kinds(cardActions({ mine: false, blocked: false, hasStatus: false, foreign: true }))).toEqual(['message', 'report-server', 'block']);
		expect(kinds(cardActions({ mine: false, blocked: true, hasStatus: false, foreign: true }))).toEqual(['unblock', 'report-server']);
	});

	it('has Unblock as the button on a blocked one, and no menu', () => {
		expect(kinds(cardActions({ mine: false, blocked: true, hasStatus: false }))).toEqual(['unblock']);
	});
});

describe('cardFacts', () => {
	const view: ProfileView = {
		user: { id: 'u', handle: 'a@x', displayName: 'Real', presence: 'online' },
		root: 'a@x',
		server: 'x',
		hasBanner: true,
		hasAvatar: true,
		bio: 'account bio',
		mutual: [{ id: 'c', name: 'Shared' } as ProfileView['mutual'][number]],
		roles: [],
		joined: 1,
		created: 2
	};

	it("gives the account's facts when it is not masked", () => {
		expect(cardFacts(view, false, undefined)).toMatchObject({ bio: 'account bio', hasBanner: true, joined: 1, created: 2 });
		expect(cardFacts(view, false, undefined).mutual).toHaveLength(1);
	});

	it('names no communities in common with oneself', () => {
		expect(cardFacts(view, false, undefined, true)).toMatchObject({ bio: 'account bio', joined: 1, mutual: [] });
	});

	it('shows nothing of the account behind a persona', () => {
		const f = cardFacts(view, true, { bio: 'persona bio' });
		expect(f).toEqual({ bio: 'persona bio', hasBanner: false, joined: 1, created: undefined, mutual: [] });
		expect(cardFacts(view, true, undefined).bio).toBeUndefined();
		expect(cardFacts(view, true, { banner: 'img' }).hasBanner).toBe(true);
	});
});

describe('roleChips', () => {
	const role = (id: string, position: number): Role => ({ id, name: id, position, hoist: false });
	const info = (id: string, position: number) => ({ id, name: id, color: null, position, permissions: 0n, hoist: false, mentionable: false });
	const set: RoleSet = { community: 'c', owner: false, position: 5, permissions: 0n, roles: [info('admin', 9), info('mod', 3), info('dev', 2), info('c', 0)] };
	const held = [role('admin', 9), role('mod', 3)];

	it('offers no × or + to who may not manage roles', () => {
		const chips = roleChips(held, null, false);
		expect(chips.held.map((r) => [r.id, r.removable])).toEqual([['admin', false], ['mod', false]]);
		expect(chips.addable).toEqual([]);
	});

	it('offers them only for roles below the own, never @everyone', () => {
		const chips = roleChips(held, set, false);
		expect(chips.held.map((r) => [r.id, r.removable])).toEqual([['admin', false], ['mod', true]]);
		expect(chips.addable.map((r) => r.id)).toEqual(['dev']);
	});

	it('offers nothing when the member is at or above the user (locked)', () => {
		const chips = roleChips(held, set, true);
		expect(chips.held.some((r) => r.removable)).toBe(false);
		expect(chips.addable).toEqual([]);
	});

	it('collapses beyond eight', () => {
		expect(ROLE_LIMIT).toBe(8);
	});
});
