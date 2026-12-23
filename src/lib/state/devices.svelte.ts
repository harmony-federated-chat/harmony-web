// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Signed-out and lost devices, and the key backup after a loss: what the app keeps of them. */

import type { Backend } from '../backend/backend';
import type { BackendEvent, BackupStatus, Id, Session, SignedOutBy } from '../backend/types';
import { initialNewWay, NewWayFlow } from '../logic/newway';
import { initialSignOut, SignOutFlow, UNKNOWN_DEVICE } from '../logic/signout';

/** The reminder is put off for this tab's session. */
const PUT_OFF = 'harmony.backupReminder';
const AT_RISK = 'harmony.backupAtRisk';

function read(store: () => Storage, key: string): boolean {
	try {
		return store().getItem(key) !== null;
	} catch {
		return false;
	}
}

function write(store: () => Storage, key: string, on: boolean) {
	try {
		if (on) store().setItem(key, '1');
		else store().removeItem(key);
	} catch {
		// Without storage it lasts as long as the page.
	}
}

/** What the state needs of the app. */
export interface DevicesHost {
	me(): Id | null;
	ended(): string | null;
	reloadSessions(): Promise<void>;
	sessions(): Session[];
}

export class DevicesState {
	/** The key backup, for the banner and the reminder. */
	backup = $state<BackupStatus | null>(null);
	/** Who signed this device out. */
	signedOut = $state<SignedOutBy | null>(null);
	/** Sessions that are signed out but whose keys still count. */
	pending = $state<Id[]>([]);
	/** The backup may be open to a lost device, until it has a new key. */
	atRisk = $state(false);
	/** The server can take keys away; until it has said so, no new backup key is offered. */
	revocations = $state(false);
	private putOff = $state(false);
	/** Names of devices seen in the list, for those that left it. */
	private names = new Map<Id, string>();

	newWayUi = $state(initialNewWay());
	signOutUi = $state(initialSignOut());
	newWay: NewWayFlow;
	signOut: SignOutFlow;

	constructor(
		private backend: Backend,
		private host: DevicesHost
	) {
		this.newWay = new NewWayFlow(backend, this.newWayUi, () => this.setAtRisk(false));
		this.signOut = new SignOutFlow(
			backend,
			this.signOutUi,
			async () => {
				this.afterLoss();
				await host.reloadSessions();
			},
			() => host.sessions()
		);
	}

	/** At sign-in: what the reminder and the banner go by. */
	async load(): Promise<void> {
		this.putOff = read(() => sessionStorage, PUT_OFF);
		this.atRisk = read(() => localStorage, `${AT_RISK}.${this.host.me()}`);
		void this.checkRevocations();
		this.backup = await this.backend.backupStatus().catch(() => null);
	}

	async checkRevocations(): Promise<void> {
		this.revocations = await this.backend.takesRevocations().catch(() => this.revocations);
	}

	/** After "Start fresh": the lost device may still know the key of the backup. */
	freshStarted(): void {
		if (this.atRisk) this.newWay.offerRemake();
	}

	/** What the warning about the backup offers while it may be open to a lost device: a new key,
	 * or a whole new backup where the server cannot take the old key away. */
	get riskOffer(): 'key' | 'backup' | null {
		if (!this.atRisk) return null;
		return this.revocations ? 'key' : 'backup';
	}

	/** With the list of sessions. */
	async sessionsListed(sessions: Session[]): Promise<void> {
		for (const s of sessions) if (s.sessionId) this.names.set(s.sessionId, s.device);
		await this.checkRevocations();
		this.pending = await this.backend.pendingSignOuts().catch(() => this.pending);
	}

	get pendingDevices(): { sessionId: Id; name: string }[] {
		return this.pending.map((sessionId) => ({ sessionId, name: this.names.get(sessionId) ?? UNKNOWN_DEVICE }));
	}

	get remind(): boolean {
		return !!this.backup?.needsNewWay && !this.putOff;
	}

	dismissReminder(): void {
		this.setPutOff(true);
	}

	private setPutOff(on: boolean) {
		this.putOff = on;
		write(() => sessionStorage, PUT_OFF, on);
	}

	/** The plain "signed out" screen: at once when the session ends while the app is open, and at a
	 * start only when a statement says who ended it (else it may just have run out). */
	get signedOutScreen(): boolean {
		return !!this.host.ended() && (!!this.host.me() || !!this.signedOut);
	}

	/** Asks again who signed this device out; the event brings it too. */
	async askSignedOut(): Promise<void> {
		this.signedOut ??= await this.backend.signedOutBy().catch(() => null);
	}

	private setAtRisk(on: boolean) {
		this.atRisk = on;
		write(() => localStorage, `${AT_RISK}.${this.host.me()}`, on);
	}

	private afterLoss() {
		const backup = this.signOutUi.report?.backup;
		if (backup === 'known' || backup === 'unchecked') this.setAtRisk(true);
		else if (backup === 'replaced' || backup === 'needs_new_way') this.setAtRisk(false);
		// "Later" was about the loss before.
		if (backup === 'needs_new_way') this.setPutOff(false);
	}

	/** "Make a new backup key"; returns what to say, if anything. */
	async replaceKey(): Promise<string | undefined> {
		const result = await this.backend.replaceBackupKey();
		if (result === 'known' || result === 'unchecked') {
			return 'The backup key could not be changed from this device. Try again from another of your devices.';
		}
		this.setAtRisk(false);
		if (result === 'none') return 'There is no backup, so there is no key to change.';
		if (result === 'needs_new_way') this.newWay.open();
		else return 'Your backup has a new key.';
	}

	event(e: BackendEvent): void {
		switch (e.type) {
			case 'signed.out':
				this.signedOut = e.by;
				break;
			case 'signouts.pending':
				this.pending = e.sessions;
				break;
			case 'backup.changed':
				this.backup = e.status;
				break;
		}
	}

	reset(): void {
		this.backup = null;
		this.signedOut = null;
		this.pending = [];
		this.names.clear();
		this.atRisk = false;
		this.revocations = false;
		this.setPutOff(false);
		this.newWay.saved();
		Object.assign(this.signOutUi, initialSignOut());
	}
}
