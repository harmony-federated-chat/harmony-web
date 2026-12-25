// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The status the user chose, kept per account on this device (`localStorage`), so that a reload
// does not make an invisible person visible. Signing out forgets it.

import type { Presence } from '../backend/types';

const KEY = 'harmony.status.';

export function readOwnStatus(userId: string): Presence {
	try {
		const kept = localStorage.getItem(KEY + userId);
		if (kept === 'idle' || kept === 'dnd' || kept === 'offline') return kept;
	} catch {
		// Storage can be unavailable; the choice then lasts for the session.
	}
	return 'online';
}

export function writeOwnStatus(userId: string, status: Presence): void {
	try {
		localStorage.setItem(KEY + userId, status);
	} catch {
		/* as above */
	}
}

export function clearOwnStatus(userId: string): void {
	try {
		localStorage.removeItem(KEY + userId);
	} catch {
		/* as above */
	}
}
