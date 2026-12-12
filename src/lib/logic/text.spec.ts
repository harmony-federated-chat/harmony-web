// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { formatAgo, formatBytes, tokenize } from './text';

describe('tokenize', () => {
	it('splits mentions from text', () => {
		expect(tokenize('hi @mira, see #welcome')).toEqual([
			{ kind: 'text', text: 'hi ' },
			{ kind: 'mention', text: '@mira' },
			{ kind: 'text', text: ', see ' },
			{ kind: 'channel', text: '#welcome' }
		]);
	});

	it('returns plain text unchanged and ignores email-like text', () => {
		expect(tokenize('no tokens')).toEqual([{ kind: 'text', text: 'no tokens' }]);
		expect(tokenize('a@b.c')).toEqual([{ kind: 'text', text: 'a@b.c' }]);
		expect(tokenize('')).toEqual([]);
	});
});

describe('formatBytes', () => {
	it('formats sizes', () => {
		expect(formatBytes(512)).toBe('512 B');
		expect(formatBytes(2048)).toBe('2.0 KB');
		expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
	});
});

describe('formatAgo', () => {
	it('reads like the desktop', () => {
		const now = 1_000_000_000;
		expect(formatAgo(now, now - 10_000)).toBe('just now');
		expect(formatAgo(now, now - 60_000)).toBe('1 minute ago');
		expect(formatAgo(now, now - 5 * 60_000)).toBe('5 minutes ago');
		expect(formatAgo(now, now - 2 * 3_600_000)).toBe('2 hours ago');
		expect(formatAgo(now, now - 86_400_000)).toBe('1 day ago');
		expect(formatAgo(now, now + 5000)).toBe('just now');
	});
});
