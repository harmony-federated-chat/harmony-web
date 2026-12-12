// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The channels and DMs this user opened last, for the empty quick search. Port of the desktop's
// `recent.rs`. Kept per account on this device (`localStorage`, see `AppState`).

/** How many places are remembered. */
export const KEEP = 10;

/** A channel of a community, or (no community) a DM. */
export interface Place {
	community: string | null;
	channel: string;
}

/** The place of a route; `null` for places that are not a channel or a DM (home, a community
 * without a channel). */
export function placeOf(nav: { communityId?: string | null; channelId?: string | null; dmId?: string | null }): Place | null {
	if (nav.communityId && nav.channelId) return { community: nav.communityId, channel: nav.channelId };
	if (nav.dmId) return { community: null, channel: nav.dmId };
	return null;
}

const same = (a: Place, b: Place) => a.community === b.community && a.channel === b.channel;

/** Newest first. */
export class Recent {
	constructor(public list: Place[] = []) {}

	/** Puts a visit first, drops its older copy, keeps the newest `KEEP`. */
	push(place: Place | null) {
		if (!place) return;
		this.list = [place, ...this.list.filter((x) => !same(x, place))].slice(0, KEEP);
	}

	/** The places that still pass `exists`, newest first. */
	shown(exists: (p: Place) => boolean): Place[] {
		return this.list.filter(exists);
	}

	toJSON() {
		return this.list;
	}

	static from(v: unknown): Recent {
		if (!Array.isArray(v)) return new Recent();
		return new Recent(
			v
				.filter((e) => e && typeof e.channel === 'string')
				.map((e) => ({ community: typeof e.community === 'string' ? e.community : null, channel: e.channel }))
				.slice(0, KEEP)
		);
	}
}
