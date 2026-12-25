// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { afterChange, anchorOf, lastTopAfter, onNewLast, pinnedAfterScroll } from './scroll';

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

describe('a scroll up in steps of a pixel', () => {
	it('adds up to leaving the end', () => {
		let pinned = true;
		let lastTop = 1000;
		for (let top = 999; top >= 500; top--) {
			const kept = lastTopAfter(pinned, { top, lastTop });
			pinned = pinnedAfterScroll(pinned, { top, lastTop, distance: 1000 - top });
			lastTop = kept;
		}
		expect(pinned).toBe(false);
	});

	it('is otherwise measured from where the view is', () => {
		expect(lastTopAfter(true, { top: 900, lastTop: 1000 })).toBe(900);
		expect(lastTopAfter(true, { top: 1001, lastTop: 1000 })).toBe(1001);
		expect(lastTopAfter(false, { top: 999, lastTop: 1000 })).toBe(999);
	});
});

describe('when the last message is another one', () => {
	const was = { id: 'm2', at: 20 };
	const then = (pinned: boolean, id: string, at: number, mine: boolean, before = was) => onNewLast(pinned, before, { id, at, mine });

	it('takes a reader at the end along', () => {
		expect(then(true, 'm3', 30, false)).toBe('end');
		expect(then(true, 'm1', 10, false)).toBe('end');
	});

	it('takes a reader further up along only for a message just written here', () => {
		expect(then(false, 'pending:n', 30, true)).toBe('end');
		// Written on another device.
		expect(then(false, 'm3', 30, true)).toBe('new');
		// The newest was deleted and one's own is the last again.
		expect(then(false, 'm1', 10, true)).toBeNull();
		// One's own, sent from here some time ago, has arrived.
		expect(then(false, 'm3', 30, true, { id: 'pending:n', at: 25 })).toBeNull();
	});

	it('says something is new only when something newer came', () => {
		expect(then(false, 'm3', 30, false)).toBe('new');
		expect(then(false, 'm1', 10, false)).toBeNull();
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

	it('is not the topmost one loaded, which older messages above may make lower', () => {
		const loaded = [
			{ id: 'a', top: 30, bottom: 80 },
			{ id: 'b', top: 80, bottom: 110 }
		];
		expect(anchorOf(loaded, 0)).toEqual({ id: 'b', offset: 80 });
		expect(anchorOf(loaded.slice(0, 1), 0)).toEqual({ id: 'a', offset: 30 });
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
