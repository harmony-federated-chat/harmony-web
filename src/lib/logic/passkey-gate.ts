// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Nobody is without a passkey (desktop `passkey_gate.rs`): an account that has none cannot sign in
 * again, so where its server requires one it is asked to add one before anything else. The dialog
 * is `PasskeyGate.svelte`.
 */

import type { Backend } from '../backend/backend';

export interface PasskeyGateUi {
	/** The account has no passkey and the server requires one. */
	missing: boolean;
	/** The browser page was opened: it is asked again until there is one. */
	waiting: boolean;
}

export const initialPasskeyGate = (): PasskeyGateUi => ({ missing: false, waiting: false });

export class PasskeyGate {
	private checked = false;
	private asking = false;

	constructor(
		private backend: Backend,
		public ui: PasskeyGateUi,
		/** Opens a page in a new tab. */
		private open: (url: string) => void
	) {}

	/** Once per sign-in. A lookup that fails (also: a server without passkeys of its own) shows nothing. */
	async check(): Promise<void> {
		if (this.checked) return;
		this.checked = true;
		try {
			this.ui.missing = await this.backend.needsPasskey();
		} catch {
			// Asked for again at the next start.
		}
	}

	add(): void {
		this.ui.waiting = true;
		this.open(this.backend.managePasskeysLink());
	}

	async recheck(): Promise<void> {
		if (!this.ui.waiting || this.asking) return;
		this.asking = true;
		try {
			if (!(await this.backend.needsPasskey())) {
				this.ui.missing = false;
				this.ui.waiting = false;
			}
		} catch {
			// The next look may get through.
		}
		this.asking = false;
	}
}
