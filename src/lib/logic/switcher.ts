// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Quick search (Ctrl+K): the results for what is typed. Port of the desktop's
// `Chat::switcher_results` and `recent_places`.
import type { Place } from './recent';

export interface Hit {
	label: string;
	/** The community's name, or "Direct message". */
	context: string;
	target: Place;
}

/** What the search looks through. */
export interface Source {
	/** Every channel of every community, in list order. */
	channels: { community: string; communityName: string; id: string; name: string }[];
	dms: { id: string; title: string }[];
	/** The places opened last, newest first. */
	recent: Place[];
	/** Where the user is now (left out of the recent places). */
	current: Place | null;
}

const same = (a: Place | null, b: Place) => !!a && a.community === b.community && a.channel === b.channel;

/** The places opened last that still exist, not the current one. */
export function recentHits(s: Source): Hit[] {
	const out: Hit[] = [];
	for (const p of s.recent) {
		if (same(s.current, p)) continue;
		if (p.community) {
			const c = s.channels.find((x) => x.community === p.community && x.id === p.channel);
			if (c) out.push({ label: c.name, context: c.communityName, target: p });
		} else {
			const d = s.dms.find((x) => x.id === p.channel);
			if (d) out.push({ label: d.title, context: 'Direct message', target: p });
		}
	}
	return out;
}

/** An empty query lists the recent places (all places when there are none); else the channels
 * and DMs whose name contains it. */
export function results(s: Source, query: string): Hit[] {
	const q = query.trim().toLowerCase();
	if (!q) {
		const recent = recentHits(s);
		if (recent.length) return recent;
	}
	const hit = (text: string) => !q || text.toLowerCase().includes(q);
	const out: Hit[] = [];
	for (const c of s.channels) {
		if (hit(c.name)) out.push({ label: c.name, context: c.communityName, target: { community: c.community, channel: c.id } });
	}
	for (const d of s.dms) {
		if (hit(d.title)) out.push({ label: d.title, context: 'Direct message', target: { community: null, channel: d.id } });
	}
	return out;
}
