// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * The own account in Settings (desktop `account.rs`, the part that is not administration): name
 * and email, passkeys, the code for a new device, data export and account deletion. The
 * widgets are in `routes/settings`.
 */

import type { Backend } from '../backend/backend';
import type { AccessLink, AccountInfo } from '../backend/types';

/** What the user is told before a code that signs in as them is shown. */
export const SHARE_WARNING =
	"Anyone with this code, link or QR code can sign in as you until it's used or expires in 15 minutes. " +
	"Don't share it or show it on a screen others can see.";

export interface AccountUi {
	info: AccountInfo | null;
	/** The profile form. */
	name: string;
	email: string;
	busy: boolean;
	notice: string | null;
	/** The warning before the new-device code is shown. */
	confirmingDevice: boolean;
	/** The code shown for a new device. */
	link: AccessLink | null;
	/** The identity provider's page, shown when the browser blocked opening it in a tab. */
	passkeyLink: string | null;
	/** Which destructive button was clicked once (`pk:<id>`, `delete-account`). */
	armed: string | null;
}

export const initialAccount = (): AccountUi => ({
	info: null,
	name: '',
	email: '',
	busy: false,
	notice: null,
	confirmingDevice: false,
	link: null,
	passkeyLink: null,
	armed: null
});

/** What the flow needs from the page. */
export interface AccountHooks {
	toast(text: string): void;
	/** Gives the user the exported file. */
	save(name: string, blob: Blob): void;
	/** Opens a page in a new tab; `false` if the browser blocked it. */
	open(url: string): boolean;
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

	/** Shows the warning. Nothing is made yet. */
	newDevice(): void {
		this.ui.confirmingDevice = true;
		this.ui.notice = null;
	}

	/** Closes the warning. Nothing was made, so nothing needs cancelling. */
	cancelNewDevice(): void {
		this.ui.confirmingDevice = false;
	}

	/** "I understand": makes the one-time code. */
	async confirmNewDevice(): Promise<void> {
		if (!this.ui.confirmingDevice || this.ui.busy) return;
		this.ui.confirmingDevice = false;
		this.ui.busy = true;
		this.ui.notice = null;
		try {
			this.ui.link = await this.backend.newDeviceLink();
		} catch (e) {
			this.ui.notice = `Could not make a link: ${message(e)}`;
		}
		this.ui.busy = false;
	}

	/** Hides the shown code and uses it up, so it cannot be used any more. */
	async hideLink(): Promise<void> {
		const link = this.ui.link;
		this.ui.link = null;
		if (!link?.code) return;
		try {
			await this.backend.cancelNewDeviceLink(link.code);
		} catch (e) {
			this.ui.notice = `The code could not be cancelled and works until it expires: ${message(e)}`;
		}
	}

	/** Reminds the user what the link allows (the page does the copying). */
	copyLink(_url: string): void {
		this.hooks.toast("Copied. Anyone with this link can sign in as you until it is used or expires. Don't share it.");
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

	async managePasskeys(): Promise<void> {
		this.ui.notice = 'Opening your identity provider in the browser.';
		this.ui.passkeyLink = null;
		try {
			const url = await this.backend.managePasskeysLink();
			// After the confirmation popup the click no longer allows opening a tab.
			if (!this.hooks.open(url)) {
				this.ui.passkeyLink = url;
				this.ui.notice = 'Use the button to open your identity provider.';
			}
		} catch (e) {
			this.ui.notice = `Could not open your identity provider: ${message(e)}`;
		}
	}

	/** The link signs in once: it is gone after use. */
	usedPasskeyLink(): void {
		this.ui.passkeyLink = null;
		this.ui.notice = null;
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
