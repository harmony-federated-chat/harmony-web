// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acceptsClick, LONG_PRESS_MS, LongPress } from './long-press';

const at = (x = 0, y = 0, extra: object = {}) => ({ pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, ...extra });

describe('LongPress', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	const start = (down = at()) => {
		const fired = vi.fn();
		const press = new LongPress();
		press.down(down, fired);
		return { press, fired };
	};

	it('fires after half a second with a finger or a pen', () => {
		for (const pointerType of ['touch', 'pen']) {
			const { fired } = start(at(0, 0, { pointerType }));
			vi.advanceTimersByTime(LONG_PRESS_MS - 1);
			expect(fired).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(fired).toHaveBeenCalledOnce();
		}
	});

	it('leaves a mouse alone', () => {
		const { fired } = start(at(0, 0, { pointerType: 'mouse' }));
		vi.advanceTimersByTime(2000);
		expect(fired).not.toHaveBeenCalled();
	});

	it('gives up when the finger moves (a scroll or a swipe), lifts, or is taken by the browser', () => {
		for (const stop of [(p: LongPress) => p.move(at(0, 20)), (p: LongPress) => p.move(at(20, 0)), (p: LongPress) => p.cancel()]) {
			const { press, fired } = start();
			stop(press);
			vi.advanceTimersByTime(2000);
			expect(fired).not.toHaveBeenCalled();
		}
		const { press, fired } = start();
		press.move(at(3, 4));
		vi.advanceTimersByTime(LONG_PRESS_MS);
		expect(fired).toHaveBeenCalledOnce();
	});

	it('gives up for a second finger (zoom)', () => {
		const { press, fired } = start();
		press.down(at(50, 50, { pointerId: 2, isPrimary: false }), fired);
		vi.advanceTimersByTime(2000);
		expect(fired).not.toHaveBeenCalled();
	});
});

describe('acceptsClick', () => {
	it('takes no click of the finger that opened the sheet', () => {
		expect(acceptsClick(false, 1)).toBe(false);
		expect(acceptsClick(true, 1)).toBe(true);
		// A click from the keyboard.
		expect(acceptsClick(false, 0)).toBe(true);
	});
});
