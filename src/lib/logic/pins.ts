// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Pinned channels (harmony-chat §5.2, v0.2): the channels a user keeps at the top of a
// community's channel list, in their own order. Port of the desktop's `pins.rs`: functions on
// the list of one community.
import type { Id } from '../backend/types';
import type { Step } from './chanlayout';

/** The most channels a user can pin in one community. */
export const MAX_PINS = 100;

/** Pins a channel at the end of the list. `false` if it is pinned already or the list is full. */
export function pin(pins: Id[], id: Id): boolean {
	if (pins.includes(id) || pins.length >= MAX_PINS) return false;
	pins.push(id);
	return true;
}

/** Unpins a channel. `false` if it was not pinned. */
export function unpin(pins: Id[], id: Id): boolean {
	const at = pins.indexOf(id);
	if (at < 0) return false;
	pins.splice(at, 1);
	return true;
}

/** Moves a pinned channel one place up or down. `false` at the edge or if not pinned. */
export function movePin(pins: Id[], id: Id, step: Step): boolean {
	const i = pins.indexOf(id);
	if (i < 0) return false;
	const j = step === 'up' ? i - 1 : i + 1;
	if (j < 0 || j >= pins.length) return false;
	[pins[i], pins[j]] = [pins[j], pins[i]];
	return true;
}

/** The pins that still name a channel the user sees, in the user's order and without repeats. */
export function existing(pins: Id[], visible: (id: Id) => boolean): Id[] {
	const out: Id[] = [];
	for (const p of pins) if (visible(p) && !out.includes(p)) out.push(p);
	return out;
}
