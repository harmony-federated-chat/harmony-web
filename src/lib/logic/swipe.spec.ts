// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { EDGE, MIN_DISTANCE, swipeOf } from './swipe';

const at = (x: number, y: number) => ({ x, y });

describe('swipeOf', () => {
	it('is a swipe right when the finger moves far enough to the right', () => {
		expect(swipeOf(at(10, 300), at(10 + MIN_DISTANCE, 310), 360)).toEqual({ dir: 'right', fromLeftEdge: true, fromRightEdge: false });
	});
	it('is a swipe left, from the right edge', () => {
		expect(swipeOf(at(355, 300), at(355 - MIN_DISTANCE - 5, 300), 360)).toEqual({ dir: 'left', fromLeftEdge: false, fromRightEdge: true });
	});
	it('knows the edges', () => {
		expect(swipeOf(at(EDGE, 0), at(EDGE + 100, 0), 360)?.fromLeftEdge).toBe(true);
		expect(swipeOf(at(EDGE + 1, 0), at(EDGE + 101, 0), 360)?.fromLeftEdge).toBe(false);
	});
	it('ignores short moves', () => {
		expect(swipeOf(at(10, 0), at(10 + MIN_DISTANCE - 1, 0), 360)).toBeNull();
	});
	it('ignores mostly vertical moves (scrolling)', () => {
		expect(swipeOf(at(10, 0), at(10 + MIN_DISTANCE + 10, 200), 360)).toBeNull();
	});
});
