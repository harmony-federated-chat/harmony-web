// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Where the user has been (desktop `app/navigation.rs`, `recent.rs`, `navhistory.rs`): back and
 * forward through the browser's own history, with the app's buttons mirroring it, the channels
 * and DMs opened last, and the quick search (Ctrl+K) that lists them.
 *
 * The mapping to the browser's history: one place per entry, the place being the path and the
 * query (`/channels/<community>/<channel>?thread=<id>`; the open thread is part of the place).
 * Back and forward are `history.go(delta)`, so the browser's buttons and the app's agree, and a
 * place that is gone (a deleted channel) is stepped over. Extra chat lanes are not places (they
 * are beside, not visited); "Make main" and every other change of the main chat is. */

import { Places } from '../logic/navhistory';
import { placeOf, Recent } from '../logic/recent';
import { parseRoute } from '../logic/routes';
import { recentHits, results, type Hit, type Source } from '../logic/switcher';
import type { AppState } from './app.svelte';

const KEY = 'harmony.recent.';

export class NavState {
	/** Bumped when the history changes, so that the buttons follow it. */
	private rev = $state(0);
	private history = new Places<string>();
	private recent = $state.raw(new Recent());
	private key = '';
	/** Quick search is open. */
	searchOpen = $state(false);
	/** The next navigation replaces the current entry of the browser's history. */
	private replacing = false;
	replaceNext() {
		this.replacing = true;
	}
	/** Steps the browser's history; replaced in tests. */
	go: (delta: number) => void = (d) => history.go(d);

	constructor(private app: AppState) {}

	load(meId: string) {
		this.key = KEY + meId;
		try {
			this.recent = Recent.from(JSON.parse(localStorage.getItem(this.key) ?? 'null'));
		} catch {
			this.recent = new Recent();
		}
	}

	/** Whether the place of a path still exists: a channel or a DM that is gone is stepped over. */
	exists(path: string): boolean {
		const r = parseRoute(path.split('?')[0]);
		if (r.kind === 'channel') return !!this.app.channel(r.communityId, r.channelId);
		if (r.kind === 'dm') return !!this.app.dm(r.dmId) && !this.app.dmHidden(r.dmId);
		if (r.kind === 'community') return !!this.app.community(r.communityId);
		return true;
	}

	/** A navigation ended on `path`: `delta` is how far the browser's history moved when it was
	 * the back or forward button (or `history.go`). */
	landed(path: string, delta?: number) {
		const r = parseRoute(path.split('?')[0]);
		// A community's own page redirects to its first channel, in place.
		if (r.kind === 'community' && !delta) return;
		const was = this.history.current;
		if (delta) this.history.moved(delta, path);
		// A draft DM that started, and a close that replaces the place, are not new places.
		else if (this.replacing || (was && parseRoute(was.split('?')[0]).kind === 'dm' && was.includes('/draft:'))) this.history.replace(path);
		else this.history.visit(path);
		this.replacing = false;
		this.rev++;
		const place = placeOf(r.kind === 'channel' ? r : r.kind === 'dm' ? { dmId: r.dmId } : {});
		if (place) {
			const next = new Recent([...this.recent.list]);
			next.push(place);
			this.recent = next;
			try {
				if (this.key) localStorage.setItem(this.key, JSON.stringify(next));
			} catch {
				/* storage can be unavailable */
			}
		}
	}

	get canBack(): boolean {
		void this.rev;
		return this.history.canBack();
	}

	get canForward(): boolean {
		void this.rev;
		return this.history.canForward();
	}

	back() {
		const d = this.history.back((p) => this.exists(p));
		if (d !== null) this.go(d);
	}

	forward() {
		const d = this.history.forward((p) => this.exists(p));
		if (d !== null) this.go(d);
	}

	// --- quick search --------------------------------------------------------------------------

	private source(): Source {
		const channels = this.app.communities.flatMap((c) =>
			(this.app.structure[c.id]?.channels ?? []).map((ch) => ({ community: c.id, communityName: c.name, id: ch.id, name: ch.name }))
		);
		const dms = this.app.listedDms.filter((d) => !d.draft).map((d) => ({ id: d.id, title: this.app.dmTitle(d) }));
		return { channels, dms, recent: this.recent.list, current: this.app.lanes.main };
	}

	/** What the search lists for what is typed; an empty query lists the places opened last. */
	search(query: string): Hit[] {
		return results(this.source(), query);
	}

	recents(): Hit[] {
		return recentHits(this.source());
	}

	/** Picks a result: a DM opens beside a channel, as the desktop's switcher does. */
	pick(hit: Hit) {
		this.searchOpen = false;
		this.app.lanes.openPlace(hit.target, 'auto');
	}
}
