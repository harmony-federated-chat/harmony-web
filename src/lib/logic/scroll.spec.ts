// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { afterChange, anchorOf, pinnedAfterScroll } from './scroll';

describe('whether the reader is at the newest message', () => {
	it('stays so while the view only moves down or not at all', () => {
		// A scroll of the app's own, seen after more was added below.
		expect(pinnedAfterScroll(true, { top: 500, lastTop: 500, distance: 300 })).toBe(true);
		expect(pinnedAfterScroll(true, { top: 520, lastTop: 500, distance: 300 })).toBe(true);
	});

	it('ends when the reader scrolls up, however little', () => {
		expect(pinnedAfterScroll(true, { top: 470, lastTop: 500, distance: 30 })).toBe(false);
		expect(pinnedAfterScroll(true, { top: 100, lastTop: 500, distance: 400 })).toBe(false);
	});

	it('is not so again from a scroll that moved nothing', () => {
		// The app's own scroll to the end, heard of once it has set out for a message further up.
		expect(pinnedAfterScroll(false, { top: 400, lastTop: 400, distance: 0 })).toBe(false);
	});

	it('is so again near the end, and at the end after the list became shorter', () => {
		expect(pinnedAfterScroll(false, { top: 450, lastTop: 400, distance: 40 })).toBe(true);
		expect(pinnedAfterScroll(false, { top: 100, lastTop: 400, distance: 200 })).toBe(false);
		expect(pinnedAfterScroll(true, { top: 300, lastTop: 400, distance: 0 })).toBe(true);
	});
});

describe('what the reader looks at', () => {
	const items = [
		{ id: 'a', top: -80, bottom: -10 },
		{ id: 'b', top: -10, bottom: 60 },
		{ id: 'c', top: 60, bottom: 120 }
	];

	it('is the first message that starts in view', () => {
		expect(anchorOf(items, 0)).toEqual({ id: 'c', offset: 60 });
	});

	it('is one that fills the view when none starts in it', () => {
		expect(anchorOf([{ id: 'a', top: -500, bottom: 900 }], 0)).toEqual({ id: 'a', offset: -500 });
		expect(anchorOf([], 0)).toBeNull();
	});
});

describe('after the list or the view changed size', () => {
	it('goes to the end for a reader who was there', () => {
		expect(afterChange(true, null, null)).toEqual({ to: 'end' });
	});

	it('keeps what a reader further up looks at where it was', () => {
		expect(afterChange(false, { id: 'c', offset: 60 }, 260)).toEqual({ by: 200 });
		expect(afterChange(false, { id: 'c', offset: 60 }, 60)).toBeNull();
		// The message is gone: nothing to go by.
		expect(afterChange(false, { id: 'c', offset: 60 }, null)).toBeNull();
	});
});
