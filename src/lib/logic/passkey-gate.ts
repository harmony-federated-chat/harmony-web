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
	/** What to do when the server refused a link: instead, or if the opened page is not enough. */
	refused: string;
	/** A lookup answered or failed: the backup reminder waits for that. */
	looked: boolean;
	/** The server has said whether one is needed. */
	told: boolean;
}

export const initialPasskeyGate = (): PasskeyGateUi => ({ missing: false, waiting: false, blocked: false, refused: '', looked: false, told: false });

/** A tab opened empty, to be sent to a page later. */
export interface PasskeyTab {
	/** `false` when it was closed or taken elsewhere meanwhile. */
	go(url: string): boolean;
	close(): void;
}

/** The server's refusals (names from `harmony-wasm`) after which no page is opened. */
const REFUSED: Record<string, string> = {
	PasskeyLinkLimited: 'Wait a minute and try again.'
};

/** An administrator gets no link, only the ordinary page: enough while they are signed in there. */
const FOR_ADMIN = 'If the page asks you to sign in, get a sign-in link from another administrator, or on the server (see the README).';

/** How long the empty tab waits for the link. */
const LINK_MS = 10_000;

export class PasskeyGate {
	private checked = false;
	private asking = false;

	constructor(
		private backend: Backend,
		public ui: PasskeyGateUi,
		/** Opens an empty tab; `null` when the browser would not. */
		private open: () => PasskeyTab | null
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
		const tab = this.open();
		this.ui.waiting = !!tab;
		this.ui.blocked = !tab;
		this.ui.refused = '';
		if (!tab) return;
		// A one-time link signs in even when the identity provider's own session has run out;
		// without one, its ordinary page.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<string>((resolve) => (timer = setTimeout(() => resolve(''), LINK_MS)));
		let once = '';
		try {
			once = await Promise.race([this.backend.passkeyLink(), late]);
		} catch (e) {
			const refused = e instanceof Error ? REFUSED[e.name] : undefined;
			if (refused) {
				tab.close();
				this.ui.waiting = false;
				this.ui.refused = refused;
				return;
			}
			if (e instanceof Error && e.name === 'PasskeyLinkForAdmin') this.ui.refused = FOR_ADMIN;
		} finally {
			clearTimeout(timer);
		}
		if (!tab.go(/^https?:\/\//i.test(once) ? once : this.backend.managePasskeysLink())) {
			this.ui.waiting = false;
			this.ui.refused = '';
		}
	}

	/** A lookup that fails (also: a server without passkeys of its own) shows and closes nothing. */
	private async look(): Promise<void> {
		if (this.asking) return;
		this.asking = true;
		try {
			const missing = await this.backend.needsPasskey();
			this.ui.told = true;
			this.ui.missing = missing;
			if (!missing) {
				this.ui.waiting = this.ui.blocked = false;
				this.ui.refused = '';
			}
		} catch {
			// The next look may get through.
		}
		this.ui.looked = true;
		this.asking = false;
	}
}
