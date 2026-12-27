// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * The own account in Settings (desktop `account.rs`, the part that is not administration): name
 * and email, passkeys, data export and account deletion. The
 * widgets are in `routes/settings`.
 */

import type { Backend } from '../backend/backend';
import type { AccountInfo } from '../backend/types';

export interface AccountUi {
	info: AccountInfo | null;
	/** The profile form. */
	name: string;
	email: string;
	busy: boolean;
	notice: string | null;
	/** Which destructive button was clicked once (`pk:<id>`, `delete-account`). */
	armed: string | null;
}

export const initialAccount = (): AccountUi => ({
	info: null,
	name: '',
	email: '',
	busy: false,
	notice: null,
	armed: null
});

/** What the flow needs from the page. */
export interface AccountHooks {
	toast(text: string): void;
	/** Gives the user the exported file. */
	save(name: string, blob: Blob): void;
	/** Opens a page in a new tab. */
	open(url: string): void;
	/** Ends this session (after the account was deleted). */
	signOut(): Promise<void>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class AccountFlow {
	constructor(
		private backend: Backend,
		public ui: AccountUi,
		private hooks: AccountHooks
	) {}

	async load(): Promise<void> {
		try {
			const info = await this.backend.accountInfo();
			this.ui.info = info;
			this.ui.name = info.name;
			this.ui.email = info.email;
		} catch (e) {
			this.ui.notice = `Could not load your account: ${message(e)}`;
		}
	}

	async saveProfile(): Promise<void> {
		this.ui.busy = true;
		this.ui.notice = null;
		try {
			await this.backend.updateAccount(this.ui.name, this.ui.email);
			this.ui.notice = 'Saved.';
		} catch (e) {
			this.ui.notice = `Not saved: ${message(e)}`;
		}
		this.ui.busy = false;
		await this.load();
	}

	arm(what: string): void {
		this.ui.armed = what;
	}

	async removePasskey(id: string): Promise<void> {
		if (this.ui.armed !== `pk:${id}`) return;
		this.ui.armed = null;
		this.ui.notice = 'Confirm in your browser to remove the passkey.';
		try {
			await this.backend.removePasskey(id);
			this.ui.notice = null;
		} catch (e) {
			this.ui.notice = `Could not remove the passkey: ${message(e)}`;
		}
		await this.load();
	}

	/** Nothing is waited for: the tab opens within the click, so the browser lets it. */
	managePasskeys(): void {
		this.ui.notice = "Opening your server's sign-in page in the browser.";
		this.hooks.open(this.backend.managePasskeysLink());
	}

	async exportData(): Promise<void> {
		if (this.ui.busy) return;
		this.ui.busy = true;
		this.ui.notice = 'Confirm in your browser to export your data.';
		try {
			const { name, blob } = await this.backend.exportMyData();
			this.hooks.save(name, blob);
			this.ui.notice = `Your data is saved as ${name}.`;
		} catch (e) {
			this.ui.notice = `Could not export your data: ${message(e)}`;
		}
		this.ui.busy = false;
	}

	async deleteAccount(): Promise<void> {
		if (this.ui.armed !== 'delete-account' || this.ui.busy) return;
		this.ui.armed = null;
		this.ui.busy = true;
		this.ui.notice = 'Confirm in your browser to delete your account.';
		try {
			await this.backend.deleteMyAccount();
		} catch (e) {
			this.ui.busy = false;
			this.ui.notice = `Could not delete your account: ${message(e)}`;
			return;
		}
		this.ui.busy = false;
		await this.hooks.signOut();
	}
}
