// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { Viewport, KEYBOARD_MIN } from './keyboard';

describe('Viewport (the on-screen keyboard)', () => {
	it('is closed at the full height', () => {
		const v = new Viewport();
		expect(v.update(800, 800)).toBe(false);
	});
	it('opens when the visible height shrinks by a keyboard', () => {
		const v = new Viewport();
		v.update(800, 800);
		expect(v.update(800, 800 - KEYBOARD_MIN)).toBe(true);
		expect(v.height).toBe(800 - KEYBOARD_MIN);
	});
	it('opens when the layout viewport shrinks with it (resizes-content)', () => {
		const v = new Viewport();
		v.update(800, 800);
		expect(v.update(450, 450)).toBe(true);
	});
	it('closes again at the full height', () => {
		const v = new Viewport();
		v.update(800, 800);
		v.update(450, 450);
		expect(v.update(800, 800)).toBe(false);
	});
	it('ignores a small change (an address bar)', () => {
		const v = new Viewport();
		v.update(800, 800);
		expect(v.update(800, 800 - KEYBOARD_MIN + 1)).toBe(false);
	});
	it('a turn of the phone starts over', () => {
		const v = new Viewport();
		v.update(800, 800, 400);
		expect(v.update(400, 400, 800)).toBe(false);
	});
});
