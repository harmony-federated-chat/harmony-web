// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's `navhistory.rs` tests, on the browser-mirroring `Places`.
import { describe, expect, it } from 'vitest';
import { CAP, Places } from './navhistory';

const any = () => true;

/** Walks the places like the browser buttons: `back` as the app does, then reports where it is. */
const goBack = (h: Places, exists: (p: string) => boolean = any) => {
	const d = h.back(exists);
	if (d === null) return null;
	const target = (h as unknown as { list: string[]; at: number }).list[(h as unknown as { at: number }).at + d];
	h.moved(d, target);
	return target;
};
const goForward = (h: Places, exists: (p: string) => boolean = any) => {
	const d = h.forward(exists);
	if (d === null) return null;
	const target = (h as unknown as { list: string[]; at: number }).list[(h as unknown as { at: number }).at + d];
	h.moved(d, target);
	return target;
};

describe('places', () => {
	it('empty has nowhere to go', () => {
		const h = new Places();
		expect(h.canBack() || h.canForward()).toBe(false);
		expect(h.back()).toBeNull();
		expect(h.forward()).toBeNull();
		h.visit('a');
		expect(h.canBack() || h.canForward()).toBe(false);
	});

	it('back then forward', () => {
		const h = new Places();
		['a', 'b', 'c'].forEach((p) => h.visit(p));
		expect(goBack(h)).toBe('b');
		expect(goBack(h)).toBe('a');
		expect(h.canBack()).toBe(false);
		expect(h.canForward()).toBe(true);
		expect(goForward(h)).toBe('b');
		expect(goForward(h)).toBe('c');
		expect(h.canForward()).toBe(false);
	});

	it('new navigation clears forward', () => {
		const h = new Places();
		h.visit('a');
		h.visit('b');
		goBack(h);
		expect(h.canForward()).toBe(true);
		h.visit('x');
		expect(h.canForward()).toBe(false);
	});

	it('consecutive duplicates are not pushed', () => {
		const h = new Places();
		h.visit('home');
		h.visit('home');
		h.visit('a');
		expect(goBack(h)).toBe('home');
		expect(h.canBack()).toBe(false);
	});

	it('capped at fifty, dropping the oldest', () => {
		const h = new Places();
		for (let i = 0; i < 61; i++) h.visit(String(i));
		let n = 0;
		let last: string | null = null;
		for (let t = goBack(h); t !== null; t = goBack(h)) {
			n++;
			last = t;
		}
		expect(n).toBe(CAP);
		expect(last).toBe('10');
	});

	it('gone places are skipped, in one step of the browser history', () => {
		const h = new Places();
		['a', 'gone', 'c'].forEach((p) => h.visit(p));
		const exists = (p: string) => p !== 'gone';
		expect(h.back(exists)).toBe(-2);
		expect(goBack(h, exists)).toBe('a');
		expect(h.canBack()).toBe(false);
		expect(h.back(exists)).toBeNull();
	});

	it('a replaced place is not a new one', () => {
		const h = new Places();
		h.visit('a');
		h.visit('draft');
		h.replace('dm');
		expect(goBack(h)).toBe('a');
		expect(goForward(h)).toBe('dm');
	});

	it('a step the history made that differs from the list starts over', () => {
		const h = new Places();
		['a', 'b'].forEach((p) => h.visit(p));
		h.moved(-1, 'zzz');
		expect(h.current).toBe('zzz');
		expect(h.canForward()).toBe(false);
	});
});
