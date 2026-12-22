// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** What a restore of the key backup found: the keys, and the parts of the backup that could not
 * be opened. */
export interface Restored {
	keys: number;
	skipped: number;
}

export function restoredText({ keys, skipped }: Restored): string {
	const done = `Restored ${keys === 1 ? '1 key' : `${keys} keys`}.`;
	if (!skipped) return done;
	const parts = skipped === 1 ? '1 part' : `${skipped} parts`;
	return `${done} ${parts} of the backup could not be opened, so some older messages may stay unreadable.`;
}
