// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** A finger (or pen) held still on a message. */

/** Before Android's own long press begins (400 to 500 ms), which would take the finger. */
export const LONG_PRESS_MS = 380;
/** How far (px) the finger may move and still be held still: more is a scroll or a swipe. */
const SLOP = 16;

export interface Contact {
	pointerId: number;
	pointerType: string;
	isPrimary: boolean;
	clientX: number;
	clientY: number;
}

export class LongPress {
	private from?: Contact;
	private timer?: ReturnType<typeof setTimeout>;

	down(e: Contact, fire: () => void) {
		// A second finger is a zoom.
		this.cancel();
		if (e.pointerType === 'mouse' || !e.isPrimary) return;
		this.from = { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, clientX: e.clientX, clientY: e.clientY };
		this.timer = setTimeout(fire, LONG_PRESS_MS);
	}

	move(e: Contact) {
		if (this.from && Math.hypot(e.clientX - this.from.clientX, e.clientY - this.from.clientY) > SLOP) this.cancel();
	}

	/** The finger lifted, or the browser took it (scrolling, zooming). */
	cancel() {
		clearTimeout(this.timer);
		this.from = undefined;
	}
}

/** Whether a click in the sheet counts: the finger that opened it lifts over it, and must press
 * nothing. `armed`: a new press began in the sheet; `detail` 0 is a click from the keyboard. */
export const acceptsClick = (armed: boolean, detail: number) => armed || detail === 0;
