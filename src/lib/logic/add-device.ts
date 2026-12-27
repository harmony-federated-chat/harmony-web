// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * "Add a device" in Settings, one step at a time (desktop `add_device.rs`). The widgets are
 * `AddDevice.svelte`.
 *
 * What the app can see of the new device: its sign-in (`signin.new`, which the server marks as
 * made with a new-device link), and its approval. A phone that only makes a passkey in its
 * browser is not seen.
 */

import { plainText } from './errors';
import type { Backend } from '../backend/backend';
import type { AccessLink, Id, SignInNotice } from '../backend/types';

/** The one line shown with a code. */
export const SHARE_WARNING = 'Only for you: anyone who sees this can sign in as you.';

/** A device given the link is approved by itself in a moment; one given only the code is not,
 * and after this long the codes are compared. */
export const APPROVE_AFTER_MS = 4_000;

export type AddStep = 'choose' | 'scan' | 'open' | 'code' | 'approve' | 'done';

export const stepNumber = (step: AddStep) => (step === 'choose' ? 1 : step === 'approve' || step === 'done' ? 3 : 2);

export interface AddDeviceUi {
	open: boolean;
	step: AddStep;
	/** The code on screen. */
	link: AccessLink | null;
	/** The code is being made. */
	busy: boolean;
	error: string | null;
	/** The code ran out. */
	expired: boolean;
	/** The new device's session, once it signed in. */
	session: Id | null;
}

export const initialAddDevice = (): AddDeviceUi => ({
	open: false,
	step: 'choose',
	link: null,
	busy: false,
	error: null,
	expired: false,
	session: null
});

export class AddDeviceFlow {
	/** Counts what is shown, so that a code that comes too late is cancelled. */
	private run = 0;
	/** Sign-ins seen before the code was made: none of them is the new device. */
	private known = new Set<Id>();
	private notices: SignInNotice[] = [];
	private expiry?: ReturnType<typeof setTimeout>;
	private approval?: ReturnType<typeof setTimeout>;

	constructor(
		private backend: Backend,
		public ui: AddDeviceUi,
		private toast: (text: string) => void
	) {}

	start(): void {
		this.reset();
		this.ui.open = true;
	}

	async choose(what: 'phone' | 'computer'): Promise<void> {
		if (what === 'computer') {
			this.ui.step = 'open';
			return;
		}
		this.ui.step = 'scan';
		await this.newCode();
	}

	async next(): Promise<void> {
		this.ui.step = 'code';
		await this.newCode();
	}

	back(): void {
		const to: AddStep = this.ui.step === 'code' ? 'open' : 'choose';
		this.drop();
		this.ui.step = to;
	}

	/** Makes the code: only after a press. */
	async newCode(): Promise<void> {
		this.drop();
		const run = this.run;
		this.ui.busy = true;
		this.known = new Set(this.notices.map((n) => n.session));
		let link: AccessLink;
		try {
			link = await this.backend.newDeviceLink();
		} catch (e) {
			if (run !== this.run) return;
			this.ui.busy = false;
			this.ui.error = `Could not make a code: ${plainText(e)}`;
			return;
		}
		if (run !== this.run) return this.cancel(link);
		this.ui.busy = false;
		this.ui.link = link;
		this.expiry = setTimeout(() => {
			if (this.ui.session) return;
			this.ui.link = null;
			this.ui.expired = true;
		}, link.expiresAt - Date.now());
	}

	/** The new-sign-in notices, whenever they change. */
	seen(notices: SignInNotice[]): void {
		this.notices = notices.map((n) => ({ ...n }));
		if (this.ui.session) {
			if (this.notices.some((n) => n.session === this.ui.session && n.approved)) this.done();
			return;
		}
		if (!this.ui.link) return;
		const found = this.notices.find((n) => n.method === 'new_device_link' && !this.known.has(n.session));
		if (!found) return;
		this.ui.session = found.session;
		if (found.approved) return this.done();
		this.approval = setTimeout(() => {
			this.ui.link = null;
			this.ui.step = 'approve';
		}, APPROVE_AFTER_MS);
	}

	close(): void {
		this.reset();
	}

	private done() {
		this.stopTimers();
		this.ui.link = null;
		this.ui.step = 'done';
	}

	/** Takes the code off the screen, and uses it up if no device did. */
	private drop() {
		this.run++;
		this.stopTimers();
		const link = this.ui.session ? null : this.ui.link;
		Object.assign(this.ui, { link: null, busy: false, error: null, expired: false, session: null });
		if (link) void this.cancel(link);
	}

	private reset() {
		this.drop();
		Object.assign(this.ui, initialAddDevice());
	}

	private stopTimers() {
		clearTimeout(this.expiry);
		clearTimeout(this.approval);
	}

	private async cancel(link: AccessLink): Promise<void> {
		try {
			await this.backend.cancelNewDeviceLink(link.code);
		} catch (e) {
			this.toast(`The code could not be cancelled and works until it expires: ${plainText(e)}`);
		}
	}
}
