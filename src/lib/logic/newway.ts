// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * The backup after a loss: the step "Your backup needs a new recovery code" and the new backup
 * after a fresh start (`NewWayDialog.svelte`, which also shows the settings' new recovery code), what settings say about replaced backups, and what the signed-out
 * screen says.
 */

import { plainText } from './errors';
import type { Backend } from '../backend/backend';
import type { OldBackup, SignedOutBy } from '../backend/types';
import { languages } from './time';

export interface NewWayUi {
	open: boolean;
	/** Why it is open: after a loss, for the settings' recovery code, or the offer of a new backup. */
	kind: 'loss' | 'settings' | 'remake';
	/** A new recovery code, shown until the user says it is saved. */
	code: string | null;
	busy: boolean;
	error: string | null;
}

export const initialNewWay = (): NewWayUi => ({
	open: false,
	kind: 'loss',
	code: null,
	busy: false,
	error: null
});

export class NewWayFlow {
	constructor(
		private backend: Backend,
		public ui: NewWayUi,
		private remade: () => void = () => {}
	) {}

	/** Opens it, unless a code is being made or shown: that stays. */
	private show(kind: NewWayUi['kind']): boolean {
		if (this.ui.busy || this.ui.code) {
			this.ui.open = true;
			return false;
		}
		Object.assign(this.ui, initialNewWay(), { open: true, kind });
		return true;
	}

	open(): void {
		this.show('loss');
	}

	/** Settings, "Create a recovery code". */
	async makeInSettings(): Promise<void> {
		if (this.show('settings')) await this.makeCode();
	}

	/** After a fresh start while a lost device may know the backup's key. */
	offerRemake(): void {
		this.show('remake');
	}

	/** "Delete it and make a new one". */
	remake(): Promise<void> {
		return this.run(async () => {
			this.shown(await this.backend.remakeBackup());
			this.remade();
		});
	}

	private shown(code: string): void {
		Object.assign(this.ui, { code, open: true });
	}

	/** "Later". Not while a code is shown: it is shown only once. */
	later(): void {
		if (!this.ui.busy && !this.ui.code) this.ui.open = false;
	}

	/** "I saved it". */
	saved(): void {
		Object.assign(this.ui, initialNewWay());
	}

	private async run(action: () => Promise<void>): Promise<void> {
		if (this.ui.busy) return;
		this.ui.busy = true;
		this.ui.error = null;
		try {
			await action();
		} catch (e) {
			this.ui.error = plainText(e);
		} finally {
			this.ui.busy = false;
		}
	}

	makeCode(): Promise<void> {
		return this.run(async () => {
			this.shown(await this.backend.createRecoveryCode());
		});
	}

	usePasskey(): Promise<void> {
		return this.run(async () => {
			await this.backend.addBackupPasskey();
			this.ui.open = false;
		});
	}
}

const day = (ts: number, locale?: string, year = true) =>
	new Date(ts).toLocaleDateString(locale ?? languages(), { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });

export function signedOutText(by: SignedOutBy, locale?: string): string {
	const who = by.name ?? 'another of your devices';
	return `This device was signed out by ${who} on ${day(by.at, locale, false)}. If that wasn't you, sign in again and choose "Continue without old messages".`;
}

/** The lines about one replaced backup. */
export function oldBackupText(old: OldBackup, locale?: string): string[] {
	const opens = [old.hasRecoveryCode && 'recovery code', old.hasPasskey && 'passkey'].filter(Boolean).join(' or ');
	const lines = [
		`Messages from before ${day(old.frozenAt, locale)} (${old.records === 1 ? '1 key' : `${old.records} keys`}).`,
		...(opens ? [`Opens with your old ${opens}.`] : []),
		old.read === 'read'
			? 'This device has read all of it.'
			: old.read === 'partly'
				? 'This device could only read part of it.'
				: old.read === 'unread'
					? 'This device has not read it yet.'
					: `This device cannot read it yet. Open it with your old ${opens || 'recovery code or passkey'}.`
	];
	if (old.goesAt !== null) lines.push(`The old backup is deleted on ${day(old.goesAt, locale)}.`);
	return lines;
}
