// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { applyReactionEvent, hasReacted, reactionCount, toggleReaction } from './reactions';

describe('toggleReaction', () => {
	it('adds a new reaction', () => {
		expect(toggleReaction([], '👍', 'u1')).toEqual([{ emoji: '👍', userIds: ['u1'] }]);
	});

	it('adds the user to an existing reaction', () => {
		const r = toggleReaction([{ emoji: '👍', userIds: ['u1'] }], '👍', 'u2');
		expect(r).toEqual([{ emoji: '👍', userIds: ['u1', 'u2'] }]);
	});

	it('removes the user, and the reaction when it empties', () => {
		const start = [{ emoji: '👍', userIds: ['u1', 'u2'] }, { emoji: '🎉', userIds: ['u1'] }];
		const a = toggleReaction(start, '👍', 'u1');
		expect(a[0].userIds).toEqual(['u2']);
		const b = toggleReaction(a, '🎉', 'u1');
		expect(b.map((x) => x.emoji)).toEqual(['👍']);
	});

	it('does not mutate and reports own reactions', () => {
		const start = [{ emoji: '👍', userIds: ['u1'] }];
		toggleReaction(start, '👍', 'u1');
		expect(start[0].userIds).toEqual(['u1']);
		expect(hasReacted(start[0], 'u1')).toBe(true);
		expect(hasReacted(start[0], 'u2')).toBe(false);
	});
});

describe('reactions from the real backend (count, tag, me)', () => {
	it('counts and own reaction come from count and me when given', () => {
		const r = { emoji: '👍', userIds: [], count: 3, tag: 't', me: true };
		expect(reactionCount(r)).toBe(3);
		expect(hasReacted(r, 'u1')).toBe(true);
		expect(reactionCount({ emoji: '👍', userIds: ['a', 'b'] })).toBe(2);
	});

	it('toggling keeps the count in step', () => {
		const start = [{ emoji: '👍', userIds: [], count: 2, tag: 't', me: false }];
		const on = toggleReaction(start, '👍', 'u1');
		expect(on[0]).toMatchObject({ count: 3, me: true });
		const off = toggleReaction(on, '👍', 'u1');
		expect(off[0]).toMatchObject({ count: 2, me: false });
		expect(toggleReaction([{ emoji: '🎉', userIds: [], count: 1, me: true }], '🎉', 'u1')).toEqual([]);
	});

	it('an event sets the count, and me when it is this account', () => {
		const start = [{ emoji: '👍', userIds: [], count: 1, tag: 't', me: false }];
		const added = applyReactionEvent(start, { tag: 't', emoji: '👍', userId: 'bob', added: true, count: 2 }, 'u1');
		expect(added[0]).toMatchObject({ count: 2, me: false });
		const mine = applyReactionEvent(added, { tag: 't', userId: 'u1', added: true, count: 3 }, 'u1');
		expect(mine[0]).toMatchObject({ count: 3, me: true });
		const gone = applyReactionEvent(mine, { tag: 't', userId: 'u1', added: false, count: 2 }, 'u1');
		expect(gone[0]).toMatchObject({ count: 2, me: false });
		expect(applyReactionEvent(gone, { tag: 't', userId: 'bob', added: false, count: 0 }, 'u1')).toEqual([]);
	});

	it('an event for a new emoji adds the reaction, one without an emoji is ignored', () => {
		const a = applyReactionEvent([], { tag: 'n', emoji: '🎉', userId: 'bob', added: true, count: 1 }, 'u1');
		expect(a).toEqual([{ emoji: '🎉', userIds: [], count: 1, tag: 'n', me: false }]);
		expect(applyReactionEvent([], { tag: 'n', userId: 'bob', added: true, count: 1 }, 'u1')).toEqual([]);
	});
});
