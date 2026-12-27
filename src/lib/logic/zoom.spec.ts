// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { MAX_SCALE, clampView, covers, fitScale, fitView, panView, toggleView, zoomAt } from './zoom';

const box = { width: 800, height: 600 };
const big = { width: 4000, height: 2000 };
const small = { width: 100, height: 50 };

describe('fitting', () => {
	it('makes a large picture as large as fits', () => {
		expect(fitScale(big, box, 0)).toBe(0.2);
		expect(fitScale(big, box, 20)).toBe(0.19);
		expect(fitScale({ width: 1000, height: 3000 }, box, 0)).toBe(0.2);
	});
	it('never makes a small picture larger than it is', () => {
		expect(fitScale(small, box, 0)).toBe(1);
		expect(fitView(small, box, 16)).toEqual({ scale: 1, x: 0, y: 0 });
	});
	it('copes with a box not measured yet', () => {
		expect(fitScale(big, { width: 0, height: 0 }, 16)).toBe(1);
	});
});

describe('limits', () => {
	it('keeps the scale between fit and 8x', () => {
		expect(clampView({ scale: 0.01, x: 0, y: 0 }, big, box, 0).scale).toBe(0.2);
		expect(clampView({ scale: 99, x: 0, y: 0 }, big, box, 0).scale).toBe(MAX_SCALE);
		expect(MAX_SCALE).toBe(8);
	});
	it('centres what is smaller than the window and bounds what is larger', () => {
		// 4000x2000 at 0.25 is 1000x500: 100 to each side, none up or down.
		expect(clampView({ scale: 0.25, x: 500, y: 40 }, big, box, 0)).toEqual({ scale: 0.25, x: 100, y: 0 });
		expect(panView({ scale: 0.25, x: 0, y: 0 }, -5000, 10, big, box, 0)).toEqual({ scale: 0.25, x: -100, y: 0 });
	});
});

describe('zooming at a point', () => {
	it('keeps the point under the pointer', () => {
		const from = { scale: 1, x: 0, y: 0 };
		const to = zoomAt(from, 2, { x: 100, y: -50 }, big, box, 0);
		// The picture point under (100, -50) was (100, -50) from its centre; at 2x it is (200, -100).
		expect(to).toEqual({ scale: 2, x: -100, y: 50 });
		expect((100 - to.x) / to.scale).toBe((100 - from.x) / from.scale);
	});
	it('is centred again when zoomed out to fit', () => {
		expect(zoomAt({ scale: 2, x: 300, y: 200 }, 0.01, { x: 100, y: 100 }, big, box, 0)).toEqual({ scale: 0.2, x: 0, y: 0 });
	});
});

describe('double press', () => {
	it('goes from fit to real size at that point, and back', () => {
		const zoomed = toggleView(fitView(big, box, 0), { x: 100, y: 0 }, big, box, 0);
		expect(zoomed).toEqual({ scale: 1, x: -400, y: 0 });
		expect(toggleView(zoomed, { x: 0, y: 0 }, big, box, 0)).toEqual({ scale: 0.2, x: 0, y: 0 });
	});
	it('doubles a picture that fits at its real size', () => {
		expect(toggleView(fitView(small, box, 0), { x: 0, y: 0 }, small, box, 0).scale).toBe(2);
	});
});

it('knows whether a point is on the picture', () => {
	const view = { scale: 1, x: 10, y: 0 };
	expect(covers(view, small, { x: 59, y: 24 })).toBe(true);
	expect(covers(view, small, { x: 61, y: 0 })).toBe(false);
	expect(covers(view, small, { x: 0, y: 26 })).toBe(false);
});
