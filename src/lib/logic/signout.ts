// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Signing out another device (the settings' Sessions): "Do you still have this device?", and for a
 * lost one "Are these yours?" about what was approved through it, the confirmation at the login
 * page (the backend's) and the result. The dialog is `SignOutDialog.svelte`.
 */

import type { Backend } from '../backend/backend';
import type { Id, KeyRemoval, LostReport, Session } from '../backend/types';

export const UNKNOWN_DEVICE = 'A device that is no longer signed in';

/** The line of a signed-out device in the list while its key still counts. */
export const PENDING_TEXT = 'Signed out. Its key is still being taken away.';

export interface Yours {
	sessionId: Id;
	name: string;
	approvedAt: number;
}

export interface SignOutUi {
	step: 'closed' | 'ask' | 'yours' | 'result';
	target: Session | null;
	/** What was approved through the lost device. */
	yours: Yours[];
	/** The ticked ones: those the user knows. */
	keep: Record<Id, boolean>;
	report: LostReport | null;
	busy: boolean;
	error: string | null;
}

export const initialSignOut = (): SignOutUi => ({
	step: 'closed',
	target: null,
	yours: [],
	keep: {},
	report: null,
	busy: false,
	error: null
});

/** What to tell about the key of a signed-out device; nothing when it is gone. */
export function keyText(key: KeyRemoval, lost: boolean): string {
	switch (key) {
		case 'pending':
			return PENDING_TEXT;
		case 'unsupported':
			return lost
				? "Your server cannot take away this device's key yet. Start fresh to be safe."
				: "Your server cannot take away this device's key yet.";
		case 'not_approved':
			return "This device isn't approved yet, so it cannot take away the other device's key. Do it from an approved device.";
		default:
			return '';
	}
}

/** The button under "Are these yours?": it signs the unticked ones out as well. */
export function reportLabel(yours: Yours[], keep: Record<Id, boolean>): string {
	const unticked = yours.filter((y) => !keep[y.sessionId]).length;
	if (unticked === 0) return 'Sign out the lost device';
	if (unticked === 1) return 'Sign out the lost and the unticked device';
	return `Sign out the lost device and ${unticked} unticked ones`;
}

/** What a loss leaves to say about the backup, and whether a new backup key helps. */
export function backupAfterLoss(report: LostReport): { text: string; offerNewKey: boolean } {
	switch (report.backup) {
		case 'known':
		case 'unchecked':
			return {
				text: 'Your backup may still be open to the lost device.',
				// An old server cannot stop the lost device from knowing the new one either.
				offerNewKey: !(report.backup === 'known' && report.key === 'unsupported')
			};
		case 'replaced':
			return { text: 'Your backup has a new key. There is nothing more to do.', offerNewKey: false };
		case 'needs_new_way':
			return { text: 'Next, your backup needs a new recovery code.', offerNewKey: false };
		default:
			return { text: '', offerNewKey: false };
	}
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `ui` may be a reactive proxy: every change goes through it. `reload` lists the sessions
 * again. */
export class SignOutFlow {
	constructor(
		private backend: Backend,
		public ui: SignOutUi,
		private reload: () => Promise<void>
	) {}

	ask(target: Session): void {
		Object.assign(this.ui, initialSignOut(), { step: 'ask', target });
	}

	cancel(): void {
		if (!this.ui.busy) Object.assign(this.ui, initialSignOut());
	}

	private async run<T>(action: () => Promise<T>): Promise<T | undefined> {
		if (this.ui.busy) return;
		this.ui.busy = true;
		this.ui.error = null;
		try {
			return await action();
		} catch (e) {
			this.ui.error = message(e);
		} finally {
			this.ui.busy = false;
		}
	}

	/** "Yes, just sign it out"; returns what to say, or nothing when it failed. */
	async justSignOut(): Promise<string | undefined> {
		const target = this.ui.target;
		if (!target) return;
		return this.run(async () => {
			const key = await this.backend.signOutDevice(target);
			Object.assign(this.ui, initialSignOut());
			await this.reload();
			return keyText(key, false) || 'Signed out.';
		});
	}

	/** "It is lost, stolen or not mine". `sessions` are the listed ones, for the names. */
	async lost(sessions: Session[]): Promise<void> {
		const id = this.ui.target?.sessionId;
		// A session that never activated has no key and approved nothing.
		if (!id) return void (await this.justSignOut());
		const found = await this.run(() => this.backend.approvedThrough([id]));
		if (!found) return;
		this.ui.yours = found
			.filter((d) => !d.current)
			.map((d) => ({
				sessionId: d.sessionId,
				name: sessions.find((s) => s.sessionId === d.sessionId)?.device ?? UNKNOWN_DEVICE,
				approvedAt: d.approvedAt
			}));
		this.ui.keep = {};
		if (this.ui.yours.length > 0) this.ui.step = 'yours';
		else await this.report();
	}

	/** Reports the device lost with the ticks as they are; on a failure the step stays. */
	async report(): Promise<void> {
		const id = this.ui.target?.sessionId;
		if (!id) return;
		await this.run(async () => {
			const keep = this.ui.yours.map((y) => y.sessionId).filter((s) => this.ui.keep[s]);
			this.ui.report = await this.backend.reportLost([id], keep);
			// The loss is done, whether or not the list can be read; the result shows once it can be closed.
			await this.reload().catch(() => {});
			this.ui.step = 'result';
		});
	}
}
