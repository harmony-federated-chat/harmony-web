// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearOwnStatus, readOwnStatus, writeOwnStatus } from './own-status';

const kept = new Map<string, string>();
let full = false;
vi.stubGlobal('localStorage', {
	getItem: (k: string) => kept.get(k) ?? null,
	setItem: (k: string, v: string) => {
		if (full) throw new Error('quota');
		kept.set(k, v);
	},
	removeItem: (k: string) => void kept.delete(k)
});

afterEach(() => {
	full = false;
	clearOwnStatus('a');
	clearOwnStatus('b');
	kept.clear();
});

describe('the kept status', () => {
	it('is per account', () => {
		writeOwnStatus('a', 'offline');
		writeOwnStatus('b', 'dnd');
		expect([readOwnStatus('a'), readOwnStatus('b')]).toEqual(['offline', 'dnd']);
		clearOwnStatus('a');
		expect([readOwnStatus('a'), readOwnStatus('b')]).toEqual(['online', 'dnd']);
	});

	it('lasts for the page when the browser refuses to store it', () => {
		writeOwnStatus('a', 'idle');
		full = true;
		writeOwnStatus('a', 'offline');
		expect(readOwnStatus('a')).toBe('offline');
		full = false;
		writeOwnStatus('a', 'dnd');
		expect(readOwnStatus('a')).toBe('dnd');
	});

	it('is checked when read', () => {
		kept.set('harmony.status.a', 'nonsense');
		expect(readOwnStatus('a')).toBe('online');
	});
});
