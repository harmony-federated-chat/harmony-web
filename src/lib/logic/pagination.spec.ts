// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { mergeOlder, oldestLoadedId } from './pagination';
import { msg } from './fixtures';

describe('pagination', () => {
	it('prepends an older page in order', () => {
		const list = [msg('c', { createdAt: 3 }), msg('d', { createdAt: 4 })];
		const merged = mergeOlder(list, [msg('a', { createdAt: 1 }), msg('b', { createdAt: 2 })]);
		expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd']);
	});

	it('drops duplicates between pages', () => {
		const list = [msg('b', { createdAt: 2 }), msg('c', { createdAt: 3 })];
		const merged = mergeOlder(list, [msg('a', { createdAt: 1 }), msg('b', { createdAt: 2 })]);
		expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'c']);
	});

	it('finds the oldest confirmed message, skipping pending ones', () => {
		const list = [msg('pending:x', { delivery: 'pending', createdAt: 0 }), msg('b', { createdAt: 2 }), msg('c', { createdAt: 3 })];
		expect(oldestLoadedId(list)).toBe('b');
		expect(oldestLoadedId([])).toBeUndefined();
	});
});
