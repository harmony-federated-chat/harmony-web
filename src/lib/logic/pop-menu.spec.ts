// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT
import { describe, expect, it } from 'vitest';
import { menuCorner, panelCorner, menuPoint } from './pop-menu';

const row = { getBoundingClientRect: () => ({ left: 20, bottom: 50 }) };
const event = (type: string, clientX: number, clientY: number) => ({ type, clientX, clientY, currentTarget: row }) as unknown as Event;

describe('the place of a menu', () => {
	it('is the pointer for a right click', () => expect(menuPoint(event('contextmenu', 90, 200))).toEqual({ x: 90, y: 200 }));
	it('is under the row for the menu key', () => expect(menuPoint(event('contextmenu', 0, 0))).toEqual({ x: 20, y: 54 }));
	it('is under the button for a press', () => expect(menuPoint(event('click', 25, 45))).toEqual({ x: 20, y: 54 }));
	it('stays on the screen', () => {
		const screen = { width: 800, height: 600 };
		expect(menuCorner({ x: 100, y: 100 }, { width: 200, height: 300 }, screen)).toEqual({ x: 100, y: 100 });
		expect(menuCorner({ x: 700, y: 500 }, { width: 200, height: 300 }, screen)).toEqual({ x: 592, y: 292 });
		expect(menuCorner({ x: 100, y: 100 }, { width: 200, height: 900 }, screen)).toEqual({ x: 100, y: 8 });
	});
});

describe('panelCorner', () => {
	const screen = { width: 800, height: 700 };
	const panel = { width: 330, height: 380 };
	it('is above the button, with the same right edge', () => {
		expect(panelCorner({ top: 600, right: 700, bottom: 630 }, panel, screen)).toEqual({ x: 370, y: 216 });
	});
	it('is below when there is no room above', () => {
		expect(panelCorner({ top: 100, right: 700, bottom: 130 }, panel, screen).y).toBe(134);
	});
	it('stays on the screen', () => {
		expect(panelCorner({ top: 350, right: 200, bottom: 380 }, panel, screen)).toEqual({ x: 8, y: 312 });
	});
});
