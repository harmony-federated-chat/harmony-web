// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { hasReacted, toggleReaction } from './reactions';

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
