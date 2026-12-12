// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The rules of the desktop's `app/extras.rs` tests, on the pure decision.
import { describe, expect, it } from 'vitest';
import { decide, Extras } from './extras';
import type { Place } from './recent';

const ch = (c: string): Place => ({ community: 'g', channel: c });
const dm = (c: string): Place => ({ community: null, channel: c });

describe('extras', () => {
	it('keeps lanes in the order opened, finds and removes them', () => {
		const e = new Extras();
		const a = e.add(dm('b'));
		const b = e.add(dm('c'));
		expect(e.list.map((x) => x.id)).toEqual([a, b]);
		expect(e.find(dm('c'))).toBe(b);
		expect(e.find(dm('zzz'))).toBeUndefined();
		e.remove(a);
		expect(e.list.map((x) => x.place)).toEqual([dm('c')]);
		// A restored id keeps the counter ahead of it.
		e.add(dm('d'), 7);
		expect(e.add(dm('e'))).toBe(8);
	});

	it('open beside adds a lane and the main chat stays', () => {
		const e = new Extras();
		expect(decide(dm('a'), e, dm('b'), 'beside')).toEqual({ kind: 'beside' });
		// The main chat opened beside itself does nothing.
		expect(decide(dm('a'), e, dm('a'), 'beside')).toEqual({ kind: 'none' });
		// Nothing open yet: the conversation becomes the main chat.
		expect(decide(null, e, dm('b'), 'beside')).toEqual({ kind: 'main' });
	});

	it('ctrl+click and plain click on the sidebar', () => {
		const e = new Extras();
		expect(decide(dm('a'), e, dm('b'), 'beside').kind).toBe('beside');
		e.add(dm('b'));
		expect(decide(dm('a'), e, dm('c'), 'click')).toEqual({ kind: 'main' });
	});

	it('a conversation already open is jumped to, not copied; a plain click swaps it in', () => {
		const e = new Extras();
		const id = e.add(dm('b'));
		expect(decide(dm('a'), e, dm('b'), 'beside')).toEqual({ kind: 'jump', id });
		expect(decide(dm('a'), e, dm('b'), 'click')).toEqual({ kind: 'swap', id });
	});

	it('a DM opened from a channel opens beside it, from the DM screen it becomes the main chat', () => {
		const e = new Extras();
		expect(decide(ch('x'), e, dm('d'), 'auto')).toEqual({ kind: 'beside' });
		const id = e.add(dm('d'));
		expect(decide(ch('x'), e, dm('d'), 'auto')).toEqual({ kind: 'jump', id });
		const f = new Extras();
		expect(decide(dm('a'), f, dm('d'), 'auto')).toEqual({ kind: 'main' });
		expect(decide(null, f, dm('d'), 'auto')).toEqual({ kind: 'main' });
		// A channel is never opened beside by itself.
		expect(decide(ch('x'), f, ch('y'), 'auto')).toEqual({ kind: 'main' });
	});
});
