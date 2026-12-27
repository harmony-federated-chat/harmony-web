// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's expressions.rs and state_tests.rs (custom emoji, the picker's search,
// shortcodes).
import { describe, expect, it } from 'vitest';
import type { CustomEmoji, Sticker } from '../backend/types';
import {
	checkName,
	emojiSuggestions,
	pickLabel,
	unicodeLabel,
	emojiLabel,
	expandShortcodes,
	parseToken,
	searchEmoji,
	searchStickers,
	suggestName,
	token,
	typedName
} from './expressions';
import { UNICODE_EMOJI } from './emoji-data';

const party: CustomEmoji = { id: 'E1', name: 'party', animated: false };
const sadCat: CustomEmoji = { id: 'E2', name: 'sad_cat', animated: true };

describe('the picker search', () => {
	it('lists custom emoji first and searches by name', () => {
		const all = searchEmoji('', [party, sadCat]);
		expect(all[0]).toEqual({ custom: party });
		expect(all.length).toBeGreaterThan(100);
		const cat = searchEmoji('cat', [party, sadCat]);
		expect(cat[0]).toEqual({ custom: sadCat });
		expect(cat.some((p) => 'unicode' in p && p.unicode === '🐱')).toBe(true);
		expect(searchEmoji('zzzzqx', [party, sadCat])).toEqual([]);
	});

	it('ignores case, spaces and colons', () => {
		expect(searchEmoji(':PARTY:', [party]).length).toBe(searchEmoji('party', [party]).length);
		expect(searchEmoji('  party ', [party])[0]).toEqual({ custom: party });
	});

	it('has the same Unicode list as the desktop', () => {
		expect(UNICODE_EMOJI.length).toBe(209);
		expect(UNICODE_EMOJI[0]).toEqual(['😀', 'grinning face smile happy']);
	});

	it('what goes into the message is the token or the emoji', () => {
		expect(token(party)).toBe('<:party:E1>');
	});

	it('finds stickers by name or description', () => {
		const wave: Sticker = { id: 'S1', name: 'wave', description: 'A Friendly Hello', animated: false };
		const dog: Sticker = { id: 'S2', name: 'dog', description: '', animated: false };
		expect(searchStickers('wav', [wave, dog])).toEqual([wave]);
		expect(searchStickers('friendly', [wave, dog])).toEqual([wave]);
		expect(searchStickers('', [wave, dog])).toEqual([wave, dog]);
	});
});

describe('shortcodes', () => {
	it('of known emoji become tokens when sending', () => {
		expect(expandShortcodes('hi :party: and :nope: <:party:E1> :party:x', [party])).toBe(
			'hi <:party:E1> and :nope: <:party:E1> <:party:E1>x'
		);
		expect(expandShortcodes(':party:', [party])).toBe('<:party:E1>');
	});

	it('leaves a time like 12:30:45 alone', () => {
		expect(expandShortcodes('at 12:30:45', [party])).toBe('at 12:30:45');
	});
});

describe('names', () => {
	it('a name is 2 to 32 characters of a-z, 0-9 and _', () => {
		expect(checkName('party_2')).toBeNull();
		for (const bad of ['a', 'x'.repeat(33), 'Party', 'a b', 'é!']) {
			expect(checkName(bad)).toBe('A name is 2 to 32 characters: a-z, 0-9 and _.');
		}
	});

	it('is suggested from a file name', () => {
		expect(suggestName('Party Parrot.gif')).toBe('party_parrot');
		expect(suggestName('--x--.png')).toBe('');
		expect(suggestName('a'.repeat(40) + '.png')).toHaveLength(32);
	});

	it('is kept to the allowed letters as typed', () => {
		expect(typedName('Party Parrot')).toBe('party_parrot');
		expect(typedName('blob-Cat2')).toBe('blob_cat2');
		expect(typedName('héllo!:')).toBe('hllo');
	});

	it('shows a token as :name: and anything else as it is', () => {
		expect(emojiLabel('<:party:E1>')).toBe(':party:');
		expect(emojiLabel('🎉')).toBe('🎉');
		expect(parseToken('<:party:E1>')).toEqual({ name: 'party', id: 'E1' });
		for (const bad of ['<::E1>', '<:a:>', '<:a:b:c>', ':a:b', '🎉']) expect(parseToken(bad)).toBeNull();
	});
});

describe(':name suggestions', () => {
	it('list custom emoji first, then Unicode, at most 8', () => {
		const got = emojiSuggestions('par', [party]);
		expect(got[0]).toEqual({ custom: party });
		expect(got.length > 1 && 'unicode' in got[1]).toBe(true);
		expect(got.length).toBeLessThanOrEqual(8);
	});

	it('in a DM (no custom emoji) are Unicode only', () => {
		const got = emojiSuggestions('par', []);
		expect(got.length).toBeGreaterThan(0);
		expect(got.every((p) => 'unicode' in p)).toBe(true);
	});

	it('are case-insensitive', () => {
		expect(emojiSuggestions('PAR', [party])[0]).toEqual({ custom: party });
	});
});

describe('unique labels', () => {
	it('no two Unicode emoji share a label', () => {
		const seen = new Map<string, string>();
		for (const [g, w] of UNICODE_EMOJI) {
			const label = unicodeLabel(g, w);
			expect(label).toMatch(/^[A-Za-z0-9_]+$/);
			expect(seen.get(label), `${label} names both ${seen.get(label)} and ${g}`).toBeUndefined();
			seen.set(label, g);
		}
	});

	it('a suggestion list has distinct labels, and party and popper differ', () => {
		for (const q of ['pa', 'party', 'smile', 'sm', 'he']) {
			const labels = emojiSuggestions(q, []).map(pickLabel);
			expect(new Set(labels).size, `${q}: ${labels}`).toBe(labels.length);
		}
		expect(unicodeLabel('\u{1F973}', 'party celebrate birthday')).not.toBe(unicodeLabel('\u{1F389}', 'party popper tada celebrate hooray'));
		expect(pickLabel({ custom: party })).toBe('party');
	});

	it('the tongue faces differ', () => {
		expect(unicodeLabel('😛', 'face tongue')).not.toBe(unicodeLabel('👅', 'tongue'));
	});
});

it('hostile text of many `<` is expanded at once', () => {
	const text = '<'.repeat(64_000) + ' <:a:1> :party:';
	const start = performance.now();
	expect(expandShortcodes(text, [{ id: '2', name: 'party', animated: false }])).toBe('<'.repeat(64_000) + ' <:a:1> <:party:2>');
	expect(performance.now() - start).toBeLessThan(500);
});
