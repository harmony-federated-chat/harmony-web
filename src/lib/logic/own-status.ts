// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The status the user chose, kept per account on this device (`localStorage`), so that a reload
// does not make an invisible person visible. Signing out forgets it.

import type { Presence } from '../backend/types';

const KEY = 'harmony.status.';

/** Choices the browser refused to store (private mode, full): they last as long as the page. */
const unkept = new Map<string, Presence>();

export function readOwnStatus(userId: string): Presence {
	const held = unkept.get(userId);
	if (held) return held;
	try {
		const kept = localStorage.getItem(KEY + userId);
		if (kept === 'idle' || kept === 'dnd' || kept === 'offline') return kept;
	} catch {
		// Storage can be unavailable; nothing was kept then.
	}
	return 'online';
}

export function writeOwnStatus(userId: string, status: Presence): void {
	try {
		localStorage.setItem(KEY + userId, status);
		unkept.delete(userId);
	} catch {
		unkept.set(userId, status);
	}
}

export function clearOwnStatus(userId: string): void {
	unkept.delete(userId);
	try {
		localStorage.removeItem(KEY + userId);
	} catch {
		/* as above */
	}
}
