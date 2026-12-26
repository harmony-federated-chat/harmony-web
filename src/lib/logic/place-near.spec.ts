// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT
import { describe, expect, it } from 'vitest';
import { placeNear } from './place-near';

const card = { width: 400, height: 500 };
const screen = { width: 1200, height: 800 };
const at = (left: number, top: number, width = 100, height = 20) => ({ left, top, right: left + width, bottom: top + height });

describe('placeNear', () => {
	it('stands to the right of what was pressed, level with it', () => {
		expect(placeNear(at(300, 100), card, screen)).toEqual({ left: 408, top: 100 });
	});
	it('goes to the left when the right has no room (the member list)', () => {
		expect(placeNear(at(1000, 100, 180), card, screen)).toEqual({ left: 592, top: 100 });
	});
	it('moves up to stay on the screen', () => {
		expect(placeNear(at(10, 760), card, screen)).toEqual({ left: 118, top: 292 });
	});
	it('starts at the top when it is taller than the screen', () => {
		expect(placeNear(at(10, 300), { width: 400, height: 900 }, screen)?.top).toBe(8);
	});
	it('has no place when neither side has room (a phone): the middle then', () => {
		expect(placeNear(at(60, 100), card, { width: 412, height: 800 })).toBeNull();
	});
});
