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
	/** The browser page was opened. */
	waiting: boolean;
	/** The browser did not open it. */
	blocked: boolean;
	/** A lookup answered or failed: the backup reminder waits for that. */
	looked: boolean;
	/** The server has said whether one is needed. */
	told: boolean;
}

export const initialPasskeyGate = (): PasskeyGateUi => ({ missing: false, waiting: false, blocked: false, looked: false, told: false });

export class PasskeyGate {
	private checked = false;
	private asking = false;

	constructor(
		private backend: Backend,
		public ui: PasskeyGateUi,
		/** Opens an empty tab and gives what sends it to a page; `null` when the browser would not. */
		private open: () => ((url: string) => void) | null
	) {}

	/** Once per sign-in. */
	async check(): Promise<void> {
		if (this.checked) return;
		this.checked = true;
		await this.look();
	}

	/** While the dialog shows (one may be added elsewhere), or until the server has answered once. */
	async recheck(): Promise<void> {
		if (this.checked && (this.ui.missing || !this.ui.told)) await this.look();
	}

	async add(): Promise<void> {
		// Opened within the press, before the server is asked, or the browser blocks it.
		const send = this.open();
		this.ui.waiting = !!send;
		this.ui.blocked = !send;
		// A one-time link signs in even when the identity provider's own session has run out;
		// without one, its ordinary page.
		if (!send) return;
		const once = await this.backend.passkeyLink().catch(() => '');
		send(/^https?:\/\//i.test(once) ? once : this.backend.managePasskeysLink());
	}

	/** A lookup that fails (also: a server without passkeys of its own) shows and closes nothing. */
	private async look(): Promise<void> {
		if (this.asking) return;
		this.asking = true;
		try {
			const missing = await this.backend.needsPasskey();
			this.ui.told = true;
			this.ui.missing = missing;
			if (!missing) this.ui.waiting = this.ui.blocked = false;
		} catch {
			// The next look may get through.
		}
		this.ui.looked = true;
		this.asking = false;
	}
}
