// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Extra chats beside the main one: which conversation each lane shows, and what opening a
// conversation does while others are open. Port of the desktop's `extras.rs` and the rules of
// `app/extras.rs`. Where the lanes sit, fold and resize is `lanes.ts` (`extra:N`); the messages
// of a lane are the usual conversation of the app.
import type { Place } from './recent';

/** One extra chat lane. A channel or a DM, never home. */
export interface ExtraChat {
	id: number;
	place: Place;
}

const same = (a: Place, b: Place) => a.community === b.community && a.channel === b.channel;

/** The extra chat lanes in the order they were opened. */
export class Extras {
	list: ExtraChat[] = [];
	private nextId = 1;

	clone(): Extras {
		const e = new Extras();
		e.list = this.list.map((x) => ({ id: x.id, place: { ...x.place } }));
		e.nextId = this.nextId;
		return e;
	}

	get(id: number): ExtraChat | undefined {
		return this.list.find((x) => x.id === id);
	}

	/** The lane showing the conversation, if any. */
	find(place: Place): number | undefined {
		return this.list.find((x) => same(x.place, place))?.id;
	}

	/** Adds a lane with a new id, or `id` when it is a restored one. */
	add(place: Place, id?: number): number {
		const made = id ?? this.nextId;
		this.nextId = Math.max(this.nextId, made + 1);
		this.list.push({ id: made, place });
		return made;
	}

	remove(id: number) {
		this.list = this.list.filter((x) => x.id !== id);
	}
}

/** How a conversation is opened: a plain click, "open beside" (Ctrl+click, middle click), or a
 * jump from a place that is not the sidebar (a DM opened from a person, quick search). */
export type How = 'click' | 'beside' | 'auto';

/** What opening does: the conversation becomes the main chat, opens in a lane, takes the main
 * chat's place from the lane that shows it (`swap`), unfolds the lane that shows it (`jump`),
 * or nothing. */
export type Opening =
	| { kind: 'main' }
	| { kind: 'beside' }
	| { kind: 'swap'; id: number }
	| { kind: 'jump'; id: number }
	| { kind: 'none' };

/** The desktop's rules: opening a DM from anywhere but the DM screen opens it beside (a channel
 * is the main chat); clicking an open lane's conversation makes it the main chat. */
export function decide(main: Place | null, extras: Extras, target: Place, how: How): Opening {
	if (main && same(main, target)) return how === 'beside' ? { kind: 'none' } : { kind: 'main' };
	const open = extras.find(target);
	const beside = how === 'beside' || (how === 'auto' && target.community === null && !!main?.community);
	if (!main) return { kind: 'main' };
	if (beside) return open === undefined ? { kind: 'beside' } : { kind: 'jump', id: open };
	return open === undefined ? { kind: 'main' } : { kind: 'swap', id: open };
}
