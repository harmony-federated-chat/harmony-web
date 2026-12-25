// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Signing in across devices (desktop `automation.rs`): "Approve a sign-in" in Settings on a
 * signed-in device, and "Show a code to approve on my other device" on the login page of one that
 * is not. Widgets: `routes/settings`, `routes/login`.
 */

import type { Backend } from '../backend/backend';
import type { QrModules, SignInCode, SignInRequest } from '../backend/types';

export const APPROVE_WARNING =
	'Only approve a code you see on a device you are holding. Approving gives that device full ' +
	'access to your account: your messages, your communities and your contacts.';

/** Core's alphabet of sign-in codes (`USER_CODE_ALPHABET`). */
const USER_CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXZ2346789';

/** The canonical `XXXX-XXXX` form of a typed code (case, spaces and the dash do not matter). */
export function normalizeUserCode(input: string): string | null {
	const chars = [...input.replace(/[\s-]/g, '').toUpperCase()];
	if (chars.length !== 8 || !chars.every((c) => USER_CODE_ALPHABET.includes(c))) return null;
	return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface ApproveUi {
	code: string;
	/** What the looked-up code would sign in. */
	request: SignInRequest | null;
	busy: boolean;
	notice: string | null;
	/** The last answer was an approval. */
	done: boolean;
}

export const initialApprove = (): ApproveUi => ({ code: '', request: null, busy: false, notice: null, done: false });

export class ApproveFlow {
	constructor(
		private backend: Backend,
		public ui: ApproveUi
	) {}

	/** The code as typed; typing starts over. */
	input(text: string): void {
		Object.assign(this.ui, { code: text, request: null, notice: null, done: false });
	}

	async lookup(): Promise<void> {
		const code = normalizeUserCode(this.ui.code);
		if (!code) {
			this.ui.notice = 'That is not a sign-in code. It has eight letters and digits, like BCDF-GHJK.';
			return;
		}
		this.ui.code = code;
		this.ui.busy = true;
		this.ui.notice = null;
		try {
			this.ui.request = await this.backend.previewSignIn(code);
		} catch (e) {
			this.ui.notice = message(e);
		}
		this.ui.busy = false;
	}

	/** Approves or refuses; only a code that was looked up, so the person has seen what it is. */
	async answer(approve: boolean): Promise<void> {
		if (!this.ui.request || this.ui.busy) return;
		const code = this.ui.code;
		this.ui.busy = true;
		this.ui.notice = null;
		try {
			await (approve ? this.backend.approveSignIn(code) : this.backend.denySignIn(code));
			Object.assign(this.ui, {
				request: null,
				code: '',
				done: approve,
				notice: approve ? 'Approved. The other device is signing in.' : 'Refused. The other device will not be signed in.'
			});
		} catch (e) {
			this.ui.notice = message(e);
		}
		this.ui.busy = false;
	}
}

export interface DeviceSignInUi {
	/** The "Show a code to approve on my other device" panel is shown. */
	open: boolean;
	code: SignInCode | null;
	qr: QrModules | null;
	error: string | null;
}

export const initialDeviceSignIn = (): DeviceSignInUi => ({ open: false, code: null, qr: null, error: null });

export class DeviceSignInFlow {
	private run = 0;

	constructor(
		private backend: Backend,
		public ui: DeviceSignInUi,
		/** Called once this device is signed in. */
		private signedIn: () => Promise<void>
	) {}

	async start(): Promise<void> {
		const run = ++this.run;
		Object.assign(this.ui, { open: true, code: null, qr: null, error: null });
		try {
			const code = await this.backend.startDeviceSignIn();
			if (run !== this.run) return;
			this.ui.code = code;
			this.ui.qr = this.backend.qrCode(code.url);
		} catch (e) {
			if (run === this.run) this.ui.error = message(e);
			return;
		}
		// Waits in the background for the approval.
		void this.backend.finishDeviceSignIn().then(
			async () => {
				if (run !== this.run) return;
				this.ui.open = false;
				await this.signedIn();
			},
			(e) => {
				if (run === this.run) this.ui.error = message(e);
			}
		);
	}

	cancel(): void {
		this.run++;
		this.backend.cancelDeviceSignIn();
		Object.assign(this.ui, initialDeviceSignIn());
	}
}
