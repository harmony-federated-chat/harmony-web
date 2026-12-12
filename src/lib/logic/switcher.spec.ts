// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { Place } from './recent';
import { recentHits, results, type Source } from './switcher';

const src = (recent: Place[], current: Place | null = null): Source => ({
	channels: [
		{ community: 'g', communityName: 'Friends', id: 'c1', name: 'general' },
		{ community: 'g', communityName: 'Friends', id: 'c2', name: 'games' }
	],
	dms: [{ id: 'd1', title: 'Bob' }],
	recent,
	current
});
const ch = (id: string): Place => ({ community: 'g', channel: id });
const dm = (id: string): Place => ({ community: null, channel: id });

describe('quick search', () => {
	it('an empty query lists the recent places, not the current one, only those that exist', () => {
		const s = src([ch('c2'), dm('d1'), ch('gone'), ch('c1')], ch('c1'));
		expect(recentHits(s).map((h) => h.label)).toEqual(['games', 'Bob']);
		expect(results(s, '  ').map((h) => [h.label, h.context])).toEqual([
			['games', 'Friends'],
			['Bob', 'Direct message']
		]);
	});

	it('with nothing recent an empty query lists everything', () => {
		expect(results(src([]), '').map((h) => h.label)).toEqual(['general', 'games', 'Bob']);
	});

	it('a query matches names, ignoring case, channels first', () => {
		expect(results(src([ch('c1')]), 'GA').map((h) => h.label)).toEqual(['games']);
		expect(results(src([]), 'b').map((h) => h.target)).toEqual([dm('d1')]);
		expect(results(src([]), 'zzz')).toEqual([]);
	});
});
