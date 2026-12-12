// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { applyFormat, completeMention, formatOfKey, mentionQuery, suggestions } from './compose-keys';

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

	it('suggests names that start with the query, then those that contain it, at most 8', () => {
		const names = ['Bea', 'Alice', 'Malik', 'alan', 'Zed'];
		expect(suggestions('al', names)).toEqual(['Alice', 'alan', 'Malik']);
		expect(suggestions('', names)).toEqual(names);
		expect(suggestions('q', names)).toEqual([]);
		expect(suggestions('', Array.from({ length: 12 }, (_, i) => `n${i}`))).toHaveLength(8);
	});

	it('completes the typed @query with the pick and a space', () => {
		const r = completeMention('hi @al and more', 6, 'Alice');
		expect(r).toEqual({ value: 'hi @Alice  and more', cursor: 10 });
	});
});
