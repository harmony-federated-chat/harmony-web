// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { formatBytes, tokenize } from './text';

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
