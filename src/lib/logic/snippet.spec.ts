// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's `snippets_strip_the_formatting` (state_tests.rs): the one-line
// preview of a message. The formatting is stripped by the core (`markdownPlainText`).
import { describe, expect, it } from 'vitest';
import { snippet } from './snippet';

describe('snippet', () => {
	it('is one line: the lines of the plain text are joined', () => {
		expect(snippet('Title\nsecond   line')).toBe('Title second line');
		expect(snippet('• a\n• b')).toBe('• a • b');
		expect(snippet('')).toBe('');
	});

	it('is cut at 80 characters with three dots', () => {
		const long = 'word '.repeat(40);
		expect(snippet(long).endsWith('...')).toBe(true);
		expect([...snippet(long)]).toHaveLength(83);
		expect(snippet('x'.repeat(80))).toBe('x'.repeat(80));
	});
});
