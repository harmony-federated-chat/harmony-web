// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Read receipts (harmony-chat §2.10.1): where the other people stopped reading, and which
// avatars go under which message. Port of the desktop's `receipts.rs`.
import type { Id, Message, ReadReceipt, ReceiptSettings } from '../backend/types';

/** A community channel shows this many avatars under a message, then "+N". */
export const CHANNEL_CAP = 5;

/** Someone whose last-read message is the one the avatars hang under. */
export interface Reader {
	user: Id;
	/** When they read it, if the host said. */
	at: number | null;
}

type Positions = Map<Id, { upTo: Id; at: number | null }>;

function moveTo(map: Positions, user: Id, upTo: Id | null, at: number | null) {
	if (upTo === null) {
		map.delete(user);
		return;
	}
	// Positions only move forward.
	const old = map.get(user);
	if (!old || old.upTo <= upTo) map.set(user, { upTo, at });
}

function spread(map: Positions, messages: Message[], me: Id): Map<Id, Reader[]> {
	const out = new Map<Id, Reader[]>();
	// Messages still being sent have no host id yet and are not read by anyone.
	const shown = messages.filter((m) => m.delivery !== 'pending');
	for (const [user, { upTo, at }] of map) {
		if (user === me) continue;
		// The message itself if it is loaded, else the latest older one (ids sort by time).
		const spot = shown.find((m) => m.id === upTo) ?? shown.findLast((m) => m.id < upTo);
		if (!spot || spot.authorId === user) continue;
		const list = out.get(spot.id) ?? [];
		list.push({ user, at });
		out.set(spot.id, list);
	}
	for (const readers of out.values()) {
		readers.sort((a, b) => (a.at ?? -1) - (b.at ?? -1) || (a.user < b.user ? -1 : a.user > b.user ? 1 : 0));
	}
	return out;
}

export class Receipts {
	private positions = new Map<Id, Positions>();
	private overrides = new Map<Id, boolean>();
	/** Bumped on every change, so views that read the receipts follow. */
	private rev = $state(0);
	send = $state(true);

	/** Replaces what is known of `channel` (the answer of the host on open). */
	set(channel: Id, list: ReadReceipt[]) {
		const map: Positions = new Map();
		for (const r of list) map.set(r.user, { upTo: r.upTo, at: r.at });
		this.positions.set(channel, map);
		this.rev++;
	}

	/** One read update; `upTo: null` retracts. */
	apply(channel: Id, user: Id, upTo: Id | null, at: number | null) {
		let map = this.positions.get(channel);
		if (!map) this.positions.set(channel, (map = new Map()));
		moveTo(map, user, upTo, at);
		this.rev++;
	}

	setSettings(s: ReceiptSettings) {
		this.send = s.send;
		this.overrides = new Map(Object.entries(s.overrides));
		this.rev++;
	}

	/** The DM's own choice, if it has one. */
	choice(channel: Id): boolean | undefined {
		void this.rev;
		return this.overrides.get(channel);
	}

	setChoice(channel: Id, choice: boolean | null) {
		if (choice === null) this.overrides.delete(channel);
		else this.overrides.set(channel, choice);
		this.rev++;
	}

	/** Whether the user's own reading is shared in `channel`. */
	sendsIn(channel: Id): boolean {
		return this.choice(channel) ?? this.send;
	}

	/** The readers to draw under each message of `messages` (oldest first), keyed by message.
	 * A position on a message that is gone goes to the latest older one that is shown; one older
	 * than everything loaded is not shown. Never `me`, and never someone under their own
	 * message. Readers under a message are ordered by read time, earliest first. */
	under(channel: Id, messages: Message[], me: Id): Map<Id, Reader[]> {
		void this.rev;
		const map = this.positions.get(channel);
		return map ? spread(map, messages, me) : new Map();
	}
}

/** The avatars to draw and how many more are hidden: community channels cap at
 * `CHANNEL_CAP`, DMs and group DMs show everyone. */
export function split(readers: Reader[], community: boolean): [Reader[], number] {
	return community && readers.length > CHANNEL_CAP ? [readers.slice(0, CHANNEL_CAP), readers.length - CHANNEL_CAP] : [readers, 0];
}
