// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's emoji_usage.rs tests.
import { describe, expect, it } from 'vitest';
import { DEFAULT_QUICK, EmojiUsage, KEEP } from './emoji-usage';

const DAY = 24 * 3600 * 1000;
const all = () => true;

describe('emoji usage', () => {
	it('nobody has favourites at first', () => {
		const u = new EmojiUsage();
		expect(u.quick(0, all)).toEqual([...DEFAULT_QUICK]);
		expect(u.top(18, 0, all)).toEqual([]);
	});

	it('the most used come first and the defaults fill up', () => {
		const u = new EmojiUsage();
		for (let i = 0; i < 3; i++) u.record('🔥', 0);
		u.record('🎉', 0);
		expect(u.quick(0, all)).toEqual(['🔥', '🎉', '👍']);
		u.record('👍', 0);
		u.record('👍', 0);
		expect(u.quick(0, all)).toEqual(['🔥', '👍', '🎉']);
	});

	it('recent use beats old heavy use', () => {
		const u = new EmojiUsage();
		for (let i = 0; i < 4; i++) u.record('😂', 0);
		u.record('🦀', 60 * DAY);
		u.record('🦀', 60 * DAY);
		expect(u.top(2, 60 * DAY, all)).toEqual(['🦀', '😂']);
	});

	it('unusable emoji are skipped', () => {
		const u = new EmojiUsage();
		u.record('<:party:e1>', 0);
		u.record('<:party:e1>', 0);
		u.record('🎉', 0);
		expect(u.quick(0, (e) => !e.startsWith('<:'))).toEqual(['🎉', '👍', '❤️']);
	});

	it('only so many are remembered', () => {
		const u = new EmojiUsage();
		for (let i = 0; i < KEEP + 10; i++) u.record('e' + i, i);
		expect(Object.keys(u.used)).toHaveLength(KEEP);
	});

	it('it round-trips as JSON, and a damaged file gives an empty record', () => {
		const u = new EmojiUsage();
		u.record('🎉', 5);
		expect(EmojiUsage.parse(JSON.stringify(u.toJSON()))).toEqual(u);
		expect(EmojiUsage.parse('not json').used).toEqual({});
		expect(EmojiUsage.parse('{"used":{"a":{"count":"x"}}}').used).toEqual({});
	});
});
