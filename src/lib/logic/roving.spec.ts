// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { rove } from './roving';

describe('rove', () => {
	it('moves between messages with up and down, and stops at the ends', () => {
		expect(rove('ArrowUp', 2, null, 3)).toEqual({ stop: 1 });
		expect(rove('ArrowDown', 0, null, 3)).toEqual({ stop: 1 });
		expect(rove('ArrowUp', 0, null, 3)).toEqual({ past: 'start' });
		expect(rove('ArrowDown', 2, null, 3)).toEqual({ past: 'end' });
	});

	it('goes into the buttons with left, right or Enter, around them, and out with Escape', () => {
		const inside = (i: number | null) => ({ inner: i, count: 4 });
		expect(rove('ArrowRight', 1, inside(null), 3)).toEqual({ inner: 0 });
		expect(rove('Enter', 1, inside(null), 3)).toEqual({ inner: 0 });
		expect(rove('ArrowLeft', 1, inside(null), 3)).toEqual({ inner: 3 });
		expect(rove('ArrowRight', 1, inside(3), 3)).toEqual({ inner: 0 });
		expect(rove('ArrowLeft', 1, inside(0), 3)).toEqual({ inner: 3 });
		expect(rove('Escape', 1, inside(2), 3)).toEqual({ stop: 1 });
	});

	it('leaves other keys, Enter on a button and Escape on a message alone', () => {
		const inside = (i: number | null) => ({ inner: i, count: 4 });
		expect(rove('Enter', 1, inside(2), 3)).toBeNull();
		expect(rove('Escape', 1, inside(null), 3)).toBeNull();
		expect(rove('a', 1, inside(null), 3)).toBeNull();
		expect(rove('ArrowRight', 1, { inner: null, count: 0 }, 3)).toBeNull();
	});
});
