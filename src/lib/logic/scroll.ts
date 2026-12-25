// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Where a list of messages stays when it, or the view on it, changes size: at its end for a reader
 * who is there, and with what is read unmoved for one who is not. Pure; the timeline measures.
 */

/** This near the end, a reader who got there is at the newest message. */
export const AT_END = 80;

/** Whether the reader is at the newest message after a scroll from `lastTop` to `top`. `distance`
 * is what is left below the view. Only a move up leaves the end, and only a move down comes back
 * to it: a scroll of the app's own may be heard of after more was added below, or after it was
 * already decided to go elsewhere. */
export function pinnedAfterScroll(pinned: boolean, { top, lastTop, distance }: { top: number; lastTop: number; distance: number }): boolean {
	if (top < lastTop - 1) return distance < 2;
	return (top > lastTop && distance < AT_END) || pinned;
}

/** The place to measure the next scroll from. A step of a pixel is not yet a move up, so for a
 * reader at the end it is kept: such steps then add up. */
export function lastTopAfter(pinned: boolean, { top, lastTop }: { top: number; lastTop: number }): number {
	return pinned && top < lastTop && top >= lastTop - 1 ? lastTop : top;
}

/** What to do when the last message is another one than `was`: go to the end, say that something
 * new is below, or neither. Only a message just written here, still on its way, takes along a
 * reader who is further up. */
export function onNewLast(
	pinned: boolean,
	was: { id: string; at: number },
	last: { id: string; at: number; mine: boolean }
): 'end' | 'new' | null {
	if (pinned || (last.mine && last.id.startsWith('pending:'))) return 'end';
	// One's own that has arrived takes the place of what was on its way.
	if (last.mine && was.id.startsWith('pending:')) return null;
	return last.at > was.at ? 'new' : null;
}

/** A message and how far below the top of the view it starts. */
export interface Anchor {
	id: string;
	offset: number;
}

/** The message that is to stay where it is: the first that starts in view, else the one that
 * fills it. The topmost one loaded only if there is no other: it loses its name line when older
 * messages of the same person come above, and what is below would move. `items` are in order,
 * measured like `viewTop`. */
export function anchorOf(items: Iterable<{ id: string; top: number; bottom: number }>, viewTop: number): Anchor | null {
	let over: Anchor | null = null;
	let topmost = true;
	for (const { id, top, bottom } of items) {
		if (top >= viewTop && !topmost) return { id, offset: top - viewTop };
		if (bottom > viewTop) over = { id, offset: top - viewTop };
		topmost = false;
	}
	return over;
}

/** What to do after a change of size; `offset` is where the anchor's message starts now. */
export function afterChange(pinned: boolean, anchor: Anchor | null, offset: number | null): { to: 'end' } | { by: number } | null {
	if (pinned) return { to: 'end' };
	if (!anchor || offset === null || offset === anchor.offset) return null;
	return { by: offset - anchor.offset };
}
