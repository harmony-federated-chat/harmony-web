// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { applyFormat, channelQuery, completeEmoji, completeMention, emojiQuery, formatOfKey, mentionQuery } from './compose-keys';

// Ported from the desktop's compose_keys.rs tests.
describe('formatting shortcuts', () => {
	it('the shortcut keys', () => {
		expect(formatOfKey('b')).toBe('bold');
		expect(formatOfKey('I')).toBe('italic');
		expect(formatOfKey('e')).toBe('code');
		expect(formatOfKey('x')).toBeNull();
	});

	it('a selection is wrapped and stays selected', () => {
		const r = applyFormat('hello world', 6, 11, 'bold');
		expect(r).toEqual({ value: 'hello **world**', start: 8, end: 13 });
		// Typing now replaces the word, inside the markers.
		const typed = r.value.slice(0, r.start) + 'x' + r.value.slice(r.end);
		expect(typed).toBe('hello **x**');
	});

	it('without a selection the markers come in pairs around the cursor', () => {
		let r = applyFormat('a ', 2, 2, 'italic');
		expect(r).toEqual({ value: 'a **', start: 3, end: 3 });
		expect(r.value.slice(0, r.start) + 'i' + r.value.slice(r.end)).toBe('a *i*');
		r = applyFormat('', 0, 0, 'code');
		expect(r).toEqual({ value: '``', start: 1, end: 1 });
	});

	it('code over several lines is a fenced block', () => {
		const r = applyFormat('a\nb', 0, 3, 'code');
		expect(r.value).toBe('```\na\nb\n```');
		expect(r.value.slice(r.start, r.end)).toBe('a\nb');
	});
});

describe('mentions', () => {
	it('the @ query before the cursor', () => {
		expect(mentionQuery('hi @al')).toEqual({ at: 3, query: 'al' });
		expect(mentionQuery('@')).toEqual({ at: 0, query: '' });
		expect(mentionQuery('mail me@example.org')).toBeNull();
		expect(mentionQuery('@al ')).toBeNull();
		expect(mentionQuery('no mention')).toBeNull();
		expect(mentionQuery('@' + 'a'.repeat(33))).toBeNull();
	});

	it('completes the typed @query with the pick and a space', () => {
		const r = completeMention('hi @al and more', 6, 'Alice');
		expect(r).toEqual({ value: 'hi @Alice  and more', cursor: 10 });
	});
});

describe('the :emoji query', () => {
	it('is a colon at a word start and two name characters', () => {
		expect(emojiQuery('hi :sm')).toEqual({ at: 3, query: 'sm' });
		expect(emojiQuery(':smile')?.query).toBe('smile');
		expect(emojiQuery('(:Sm_1')?.query).toBe('Sm_1');
		for (const no of [':', ':s', '10:30', 'https://x.org', 'see 10:30 pm', 'a:sm', ':smile:', ':sm ile', ':s-m', '']) {
			expect(emojiQuery(no), no).toBeNull();
		}
		expect(emojiQuery(':' + 'a'.repeat(33))).toBeNull();
		expect(emojiQuery(':' + 'a'.repeat(32))).not.toBeNull();
	});

	it('picking replaces :query with the emoji, without a trailing space', () => {
		expect(completeEmoji('hi :par', 7, '<:party:E1>')).toEqual({ value: 'hi <:party:E1>', cursor: 14 });
		expect(completeEmoji('a :sm more', 5, '😀')).toEqual({ value: 'a 😀 more', cursor: 4 });
		expect(completeEmoji('l1\n:sm', 6, '😀').value).toBe('l1\n😀');
	});
});

describe('channel words', () => {
	it('finds the #word being typed, and leaves headings and fragments alone', () => {
		expect(channelQuery('see #gen')).toEqual({ at: 4, query: 'gen' });
		expect(channelQuery('#')).toEqual({ at: 0, query: '' });
		for (const line of ['# Title', '## Title', '##', 'issue#4', '#gen ', 'none']) expect(channelQuery(line), line).toBeNull();
	});

	it('completes the #word', () => {
		expect(completeMention('go #gen now', 7, 'general', '#')).toEqual({ value: 'go #general  now', cursor: 12 });
	});
});
