// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `pins.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import { MAX_PINS, existing, movePin, pin, unpin } from './pins';

describe('pinned channels', () => {
	it('pins go to the end once', () => {
		const p = ['a'];
		expect(pin(p, 'b')).toBe(true);
		expect(pin(p, 'a')).toBe(false);
		expect(p).toEqual(['a', 'b']);
	});

	it('the list has a limit', () => {
		const p = Array.from({ length: MAX_PINS }, (_, i) => String(i));
		expect(pin(p, 'x')).toBe(false);
		expect(p.length).toBe(MAX_PINS);
	});

	it('unpin removes only that one', () => {
		const p = ['a', 'b', 'c'];
		expect(unpin(p, 'b')).toBe(true);
		expect(unpin(p, 'b')).toBe(false);
		expect(p).toEqual(['a', 'c']);
	});

	it('pins move and stop at the edges', () => {
		const p = ['a', 'b', 'c'];
		expect(movePin(p, 'c', 'up')).toBe(true);
		expect(p).toEqual(['a', 'c', 'b']);
		expect(movePin(p, 'a', 'up')).toBe(false);
		expect(movePin(p, 'b', 'down')).toBe(false);
		expect(movePin(p, 'zz', 'down')).toBe(false);
		expect(movePin(p, 'a', 'down')).toBe(true);
		expect(p).toEqual(['c', 'a', 'b']);
	});

	it('gone channels drop out silently', () => {
		expect(existing(['c', 'gone', 'a', 'c'], (c) => c !== 'gone')).toEqual(['c', 'a']);
	});
});
