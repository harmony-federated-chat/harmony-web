// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * A message that waits for its keys shows a quiet loading line at first: the keys are mostly a
 * moment away. When it was first seen is kept here, so that scrolling does not start it again.
 */

/** How long the line stands before the message says what it waits for. */
export const QUIET_MS = 5000;

const MAX = 2000;
const since = new Map<string, number>();

/** How much of the quiet time is left. The first look at a message starts it. */
export function quietLeft(id: string, now = Date.now()): number {
	let from = since.get(id);
	if (from === undefined) {
		from = now;
		since.set(id, from);
		if (since.size > MAX) since.delete(since.keys().next().value!);
	}
	return Math.max(0, from + QUIET_MS - now);
}

export function noteReadable(id: string): void {
	since.delete(id);
}

/** The line's width in percent, so that several do not look like one block. */
export function lineWidth(id: string): number {
	let sum = 0;
	for (const c of id) sum = (sum * 31 + c.charCodeAt(0)) % 997;
	return 30 + (sum % 41);
}
