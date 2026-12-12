// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's `recent.rs` tests.
import { describe, expect, it } from 'vitest';
import { KEEP, placeOf, Recent, type Place } from './recent';

const ch = (g: string, c: string): Place => ({ community: g, channel: c });
const dm = (c: string): Place => ({ community: null, channel: c });

describe('recent places', () => {
	it('newest first without duplicates', () => {
		const r = new Recent();
		r.push(ch('g', 'a'));
		r.push(dm('d'));
		r.push(ch('g', 'b'));
		r.push(ch('g', 'a'));
		expect(r.shown(() => true)).toEqual([ch('g', 'a'), ch('g', 'b'), dm('d')]);
	});

	it('is capped and ignores home', () => {
		const r = new Recent();
		for (let i = 0; i < 15; i++) r.push(ch('g', `c${i}`));
		r.push(placeOf({}));
		r.push(placeOf({ communityId: 'g' }));
		const v = r.shown(() => true);
		expect(v).toHaveLength(KEEP);
		expect(v[0]).toEqual(ch('g', 'c14'));
	});

	it('gone entries are skipped', () => {
		const r = new Recent();
		r.push(ch('g', 'a'));
		r.push(ch('g', 'b'));
		expect(r.shown((p) => p.channel !== 'b')).toEqual([ch('g', 'a')]);
	});

	it('survives json and garbage', () => {
		const r = new Recent();
		r.push(ch('g', 'a'));
		r.push(dm('d'));
		expect(Recent.from(JSON.parse(JSON.stringify(r))).list).toEqual(r.list);
		expect(Recent.from('x').list).toEqual([]);
		expect(Recent.from([{ nope: 1 }, null]).list).toEqual([]);
	});

	it('names the place of a route', () => {
		expect(placeOf({ dmId: 'd' })).toEqual(dm('d'));
		expect(placeOf({ communityId: 'g', channelId: 'c' })).toEqual(ch('g', 'c'));
	});
});
