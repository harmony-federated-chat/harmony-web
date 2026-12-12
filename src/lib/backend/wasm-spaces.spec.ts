// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `real/rail.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import type { RailEntry } from './types';
import { hex, keepPins, layout, parseHex, pins, spaces } from './wasm-spaces';

describe('the rail in the space list', () => {
	it('colours round trip', () => {
		expect(hex([0x5b, 0x8d, 0xef])).toBe('#5b8def');
		expect(parseHex('#5b8def')).toEqual([0x5b, 0x8d, 0xef]);
		expect(parseHex('5b8def')).toBeNull();
		expect(parseHex('#5b8de')).toBeNull();
	});

	it('an arrangement survives the space list', () => {
		const entries: RailEntry[] = [
			{ community: 'a' },
			{ folder: { id: 'f1', name: 'Games', color: '#010203', communities: ['c', 'b'] } },
			{ community: 'd' }
		];
		const list = spaces(entries, () => 'example.org');
		expect(list.length).toBe(5);
		expect(layout(list)).toEqual(entries);
		// The order the server returns them in does not matter.
		expect(layout([...list].reverse())).toEqual(entries);
	});

	it('dms and dangling folders are ignored', () => {
		const base = { position: 0 };
		const list = [
			{ ...base, key: 'h/d1', host: 'h', kind: 'dm' as const, id: 'd1' },
			{ ...base, key: 'h/a', host: 'h', kind: 'community' as const, id: 'a', folder: 'missing' }
		];
		expect(layout(list)).toEqual([{ community: 'a' }]);
	});

	it('pins come from the community spaces and survive a rearrangement', () => {
		const entries: RailEntry[] = [{ community: 'a' }, { community: 'b' }];
		const current = spaces(entries, () => 'example.org');
		current[0].pinned = ['x', 'y'];
		const found = pins(current);
		expect(found).toEqual({ a: ['x', 'y'] });
		const wanted = spaces([entries[1], entries[0]], () => 'example.org');
		expect(pins(wanted)).toEqual({});
		keepPins(wanted, current);
		expect(pins(wanted)).toEqual(found);
	});
});
