// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The lanes beside the conversation and the extra chats in them (desktop `app/lanes.rs`,
 * `app/extras.rs`): which are open, what the window has room for, what opening a conversation
 * does while others are open. The main chat is the page (the URL); the extras live here and
 * are remembered on this device. The widgets are in `components/`. */

import { decide, Extras, type How } from '../logic/extras';
import { extraId, extraLane, Lanes, Memory, room, type Lane, type LaneDrag, type SavedExtra } from '../logic/lanes';
import type { Place } from '../logic/recent';
import { channelPath, dmPath } from '../logic/routes';
import type { AppState } from './app.svelte';

/** The narrowest window that shows lanes beside the chat; narrower ones keep one view and
 * show a side panel over it. */
export const WIDE_MIN = 1100;
/** How long a lane flashes after a click jumped to it (ms). */
const FLASH_MS = 1200;
const KEY = 'harmony.lanes.';

export const pathOf = (p: Place): string => (p.community ? channelPath(p.community, p.channel) : dmPath(p.channel));

export class LaneState {
	lanes = $state.raw(new Lanes());
	extras = $state.raw(new Extras());
	/** The main chat: the place of the page. */
	main = $state<Place | null>(null);
	/** The thread open in the main chat's thread lane (`?thread=` of the page). */
	thread = $state<string | null>(null);
	/** The window's width. */
	width = $state(0);
	/** The side panel over the chat in a narrow window. */
	panel = $state<Lane | null>(null);
	/** The extra lane that flashes because a click jumped to it, and until when. */
	flash = $state<{ id: number; until: number } | null>(null);
	/** The lane whose channel switcher is open. */
	menu = $state<number | null>(null);
	/** Goes to a path of the app; set by the page (SvelteKit's `goto`). */
	navigate: (path: string, replace?: boolean) => void = () => {};

	private memory = new Memory();
	private key = '';
	/** Lanes were opened or closed here: what was left last time does not replace that. */
	private touched = false;

	constructor(private app: AppState) {}

	/** Whether the window shows lanes beside the chat. */
	wide = $derived(this.width >= WIDE_MIN);
	/** Two people need no list of members; a channel and a group have one. */
	private noMembers = $derived.by(() => !!this.main && !this.main.community && this.app.dm(this.main.channel)?.kind !== 'group');
	/** The open lanes, without what this conversation does not show. */
	private here = $derived.by(() => {
		if (!this.noMembers) return this.lanes;
		const l = this.lanes.clone();
		l.hidden = 'members';
		return l;
	});
	/** The lanes as drawn. */
	placed = $derived(this.here.layout(room(this.width)));

	get room(): number {
		return room(this.width);
	}

	// --- remembering -------------------------------------------------------------------------

	/** Loads what this account left (per channel lanes, widths, extra chats), beside what was
	 * opened while the start was still loading. */
	load(meId: string) {
		const key = KEY + meId;
		// Another account's lanes are not carried over.
		const other = !!this.key && this.key !== key;
		this.key = key;
		try {
			this.memory = Memory.from(JSON.parse(localStorage.getItem(this.key) ?? 'null'));
		} catch {
			this.memory = new Memory();
		}
		let lanes = other ? new Lanes() : this.lanes.clone();
		lanes.widths = this.memory.widths.clone();
		const extras = other ? new Extras() : this.extras.clone();
		for (const s of this.memory.extras) {
			const place = { community: s.community, channel: s.channel };
			// Missing ones (left channels, closed DMs) are dropped, and the one in the middle.
			// A community still on its way may have it: `prune` sees to it then.
			const inMiddle = this.main && this.main.community === place.community && this.main.channel === place.channel;
			const coming = !!place.community && this.app.arriving(place.community);
			if (inMiddle || !(coming || this.exists(place)) || extras.find(place) !== undefined) continue;
			const id = extras.add(place, extras.get(s.id) ? undefined : s.id);
			lanes.open(extraLane(id));
			if (s.collapsed) lanes.collapse(extraLane(id));
		}
		if (this.main && !this.touched) lanes = this.memory.restore(this.main.channel, lanes);
		else if (this.main) this.memory.remember(this.main.channel, lanes);
		this.lanes = lanes;
		this.extras = extras;
	}

	/** A community is in: the extra chats of channels it does not have are closed. */
	prune(communityId: string) {
		if (!this.app.structure[communityId]) return;
		for (const x of this.extras.list) if (x.place.community === communityId && !this.exists(x.place)) this.close(extraLane(x.id));
	}

	private save() {
		if (!this.key) return;
		this.memory.widths = this.lanes.widths.clone();
		this.memory.extras = this.lanes.extras().flatMap(([id, collapsed]): SavedExtra[] => {
			const x = this.extras.get(id);
			return x ? [{ id, community: x.place.community, channel: x.place.channel, collapsed }] : [];
		});
		try {
			localStorage.setItem(this.key, JSON.stringify(this.memory));
		} catch {
			/* storage can be unavailable; the lanes then last for the session */
		}
	}

	private mutate(fn: (l: Lanes) => void) {
		this.touched = true;
		const l = this.lanes.clone();
		l.hidden = this.noMembers ? 'members' : undefined;
		fn(l);
		l.hidden = undefined;
		this.lanes = l;
		if (this.main) this.memory.remember(this.main.channel, l);
		this.save();
	}

	/** Whether the place still exists (a channel the account is in, or one of its DMs). */
	exists(p: Place): boolean {
		return p.community ? !!this.app.channel(p.community, p.channel) : !!this.app.dm(p.channel);
	}

	// --- the main chat -----------------------------------------------------------------------

	/** The page moved to `place` (or away from chats, `null`): the lanes left in that channel
	 * come back; the extra chats stay. */
	enter(place: Place | null) {
		const old = this.main;
		if (old && place && old.community === place.community && old.channel === place.channel) return;
		if (old) this.memory.remember(old.channel, this.lanes);
		this.main = place;
		// A conversation stands in one place: in the middle now, it is closed beside (what was
		// written for it stays with the input field's memory).
		const beside = place ? this.extras.find(place) : undefined;
		if (beside !== undefined) {
			this.removeExtra(beside);
			const l = this.lanes.clone();
			l.close(extraLane(beside));
			this.lanes = l;
		}
		if (place) {
			const l = this.memory.restore(place.channel, this.lanes);
			this.lanes = l;
			this.panel = null;
		}
		this.save();
	}

	/** A forum shows its posts in the main area: its thread lane exists for an open post only. */
	settle(forum: boolean, threadOpen: boolean) {
		const l = this.lanes.clone();
		l.settle(forum, threadOpen);
		if (JSON.stringify(l) !== JSON.stringify(this.lanes)) this.mutate((x) => x.settle(forum, threadOpen));
	}

	// --- lanes -------------------------------------------------------------------------------

	/** A header button: open a closed lane, expand a collapsed one, close a shown one. */
	toggle(lane: Lane) {
		if (this.shown(lane)) this.close(lane);
		else this.open(lane);
	}

	open(lane: Lane) {
		if (!this.wide) this.panel = lane;
		else this.mutate((l) => l.open(lane));
	}

	/** Whether the lane is shown (or, in a narrow window, its panel is). */
	shown(lane: Lane): boolean {
		return this.wide ? this.here.isShown(lane, this.room) : this.panel === lane;
	}

	collapse(lane: Lane) {
		this.mutate((l) => l.collapse(lane));
	}

	/** Closes a lane; an extra chat is forgotten with its draft. */
	close(lane: Lane) {
		// Closing the thread lane closes the open thread (its place is in the URL).
		if (lane === 'threads' && this.thread && this.main?.community) this.navigate(channelPath(this.main.community, this.main.channel), true);
		if (!this.wide) {
			if (this.panel === lane) this.panel = null;
			return;
		}
		const id = extraId(lane);
		if (id !== undefined) this.removeExtra(id);
		this.mutate((l) => l.close(lane));
	}

	private removeExtra(id: number) {
		const e = this.extras.clone();
		e.remove(id);
		this.extras = e;
		if (this.menu === id) this.menu = null;
	}

	resize(lane: Lane, w: number) {
		this.mutate((l) => l.resize(lane, w, this.room));
	}

	/** A press on a lane's left edge at window position `x`. */
	press(lane: Lane, x: number): LaneDrag {
		return this.here.press(lane, x, this.room);
	}

	/** The pointer moved to `x` during the drag `d`. */
	dragTo(d: LaneDrag, x: number) {
		this.mutate((l) => l.drag(d, x, this.room));
	}

	/** Back to the default width (double click on the edge). */
	resetWidth(lane: Lane) {
		this.mutate((l) => l.resetWidth(lane));
	}

	/** A click on a conversation of the sidebar: Ctrl+click or a middle click opens it beside,
	 * a plain click on one a lane shows makes it the main chat. Returns whether it was handled
	 * (the link then does not navigate). */
	sidebarClick(e: MouseEvent, place: Place): boolean {
		if (!this.wide) return false;
		if (e.button === 1 || e.ctrlKey || e.metaKey) {
			e.preventDefault();
			this.openPlace(place, 'beside');
			return true;
		}
		if (e.button === 0 && !e.shiftKey && this.extras.find(place) !== undefined) {
			e.preventDefault();
			this.openPlace(place, 'click');
			return true;
		}
		return false;
	}

	// --- extra chats -------------------------------------------------------------------------

	/** Opens a conversation as the desktop does (see `decide`): beside, as the main chat, or by
	 * jumping to the lane that shows it. */
	openPlace(target: Place, how: How) {
		if (!this.exists(target)) return;
		// Without lanes there is only the main chat.
		const effective = this.wide ? how : how === 'beside' || how === 'auto' ? 'click' : how;
		const o = decide(this.main, this.extras, target, effective);
		this.menu = null;
		switch (o.kind) {
			case 'main':
				this.navigate(pathOf(target));
				break;
			case 'beside': {
				const e = this.extras.clone();
				const id = e.add(target);
				this.extras = e;
				this.mutate((l) => l.open(extraLane(id)));
				// Its field is the one just opened.
				this.app.fieldRequest = { id: target.channel, why: 'channel' };
				break;
			}
			case 'jump':
				this.jumpTo(o.id);
				break;
			case 'swap':
				this.makeMain(o.id);
				break;
			case 'none':
				break;
		}
	}

	/** Unfolds an extra lane and lights it up for a moment. */
	private jumpTo(id: number) {
		this.mutate((l) => l.open(extraLane(id)));
		this.flash = { id, until: Date.now() + FLASH_MS };
		setTimeout(() => {
			if (this.flash?.id === id) this.flash = null;
		}, FLASH_MS);
	}

	/** Swaps an extra lane with the main chat: the old main chat takes the lane's place. */
	makeMain(id: number) {
		const x = this.extras.get(id);
		if (!x) return;
		const target = x.place;
		const old = this.main;
		const e = this.extras.clone();
		if (old) {
			const mine = e.get(id);
			if (mine) mine.place = { ...old };
		} else {
			e.remove(id);
			this.mutate((l) => l.close(extraLane(id)));
		}
		this.extras = e;
		this.menu = null;
		this.save();
		this.navigate(pathOf(target));
	}

	/** Shows another channel of the same community in the lane; one that a lane shows already
	 * is unfolded instead. */
	switchExtra(id: number, channel: string) {
		const x = this.extras.get(id);
		if (!x?.place.community) return;
		const place = { community: x.place.community, channel };
		this.menu = null;
		if (this.main && this.main.community === place.community && this.main.channel === channel) return;
		const other = this.extras.find(place);
		if (other !== undefined) {
			this.jumpTo(other);
			return;
		}
		this.app.fieldRequest = { id: channel, why: 'channel' };
		const e = this.extras.clone();
		const mine = e.get(id);
		if (mine) mine.place = place;
		this.extras = e;
		this.save();
	}

	/** The first message of a draft lane went out: the lane shows the real conversation, or closes
	 * where that one is shown already (they wrote first): it stands in one place. */
	draftStarted(draft: string, real: string) {
		const id = this.extras.find({ community: null, channel: draft });
		if (id === undefined) return;
		const main = !!this.main && !this.main.community && this.main.channel === real;
		if (main || this.extras.find({ community: null, channel: real }) !== undefined) {
			this.removeExtra(id);
			this.mutate((l) => l.close(extraLane(id)));
		} else {
			const e = this.extras.clone();
			const x = e.get(id);
			if (x) x.place = { community: null, channel: real };
			this.extras = e;
		}
		this.save();
	}

	/** What a lane calls its conversation: the channel's name, or the DM's title. */
	titleOf(id: number): string {
		const p = this.extras.get(id)?.place;
		if (!p) return '';
		if (p.community) return this.app.channel(p.community, p.channel)?.name ?? '';
		const dm = this.app.dm(p.channel);
		return dm ? this.app.dmTitle(dm) : '';
	}

	/** The DMs the "+" offers to open beside the main chat: the most recently active first, not the
	 * main chat or an open extra, not drafts. */
	besideDms(): string[] {
		return this.app.listedDms
			.filter((d) => !d.draft)
			.filter((d) => !(this.main && !this.main.community && this.main.channel === d.id) && this.extras.find({ community: null, channel: d.id }) === undefined)
			.sort((a, b) => b.lastMessageAt - a.lastMessageAt)
			.slice(0, 6)
			.map((d) => d.id);
	}
}
