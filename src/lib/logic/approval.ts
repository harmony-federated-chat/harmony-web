// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Device approval in the app (harmony-chat §4.2.7), ported from the desktop's `approval.rs`:
 * the new-sign-in notices with "Approve" and "This wasn't me", and the waiting screen of a
 * device nobody approved yet (key backup with a passkey or the recovery code, "Start fresh").
 * The widgets are `ApprovalBanner.svelte` and `WaitingScreen.svelte`.
 */

import { plainText } from './errors';
import type { Backend } from '../backend/backend';
import type { Approval, BackendEvent, BackupStatus, Id, SignInNotice, Held } from '../backend/types';

/** What "Trust only this device" does, told before it is done on an approved device. */
export const TRUST_POINTS = [
	"Your other devices can't read your messages until you approve them again.",
	'Your contacts can see that you did this.',
	'This device can still read what it can read now.'
];

/** The same for "Continue without old messages", on a device nobody approved. */
export const CONTINUE_POINTS = [
	'This device becomes the only one you trust.',
	"Your other devices can't read your messages until you approve them again.",
	'Your contacts can see that you did this.',
	'Old messages may stay unreadable here.'
];

/** One line, while a lost device may still know the key of the backup. */
export const atRiskLine = (revocations: boolean) =>
	`The lost device may still open your key backup.${revocations ? ' Afterwards you can make a new one.' : ''}`;

/** What core answers while the new device has only announced itself (`start_verification` in
 * `harmony-client`); it has no code of its own. */
const NOT_ASKED = 'that device has not asked for approval yet';
export const NOT_READY = 'The new device is not ready yet. Try again in a moment.';
const RETRY_EVERY_MS = 1_000;
const RETRY_FOR_MS = 10_000;

/** New sign-ins shown at once; older ones wait until these are dismissed. */
export const SHOWN = 2;

export interface ApprovalUi {
	/** Whether this device may read. */
	state: Approval;
	/** New sign-ins to show, newest first. */
	notices: SignInNotice[];
	/** The recovery code as typed. */
	recovery: string;
	busy: boolean;
	error: string | null;
	/** "Start fresh" was clicked once and asks to be confirmed. */
	freshArmed: boolean;
	/** The comparison codes of waiting sign-ins, by session, once the new device answered. */
	codes: Record<Id, string>;
	/** The sign-in "Approve" was pressed for, until its code is there. */
	comparing: Id | null;
	/** That device has not asked for approval yet, and is asked again. */
	waiting: boolean;
	/** This waiting device's own comparison code, once an approving device asked. */
	ownCode: string | null;
	/** The key backup, for the waiting screen. */
	backup: BackupStatus | null;
}

export const initialApproval = (): ApprovalUi => ({
	state: 'approved',
	notices: [],
	recovery: '',
	busy: false,
	error: null,
	freshArmed: false,
	codes: {},
	comparing: null,
	waiting: false,
	ownCode: null,
	backup: null
});

/** `123 456` for a six-digit code. */
export const spaced = (code: string) => (/^\d{6}$/.test(code) ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

/** How a sign-in happened, as the notice says it (desktop `SignInNotice::method_label`). */
export function methodLabel(method: string): string {
	switch (method) {
		case 'device_flow':
			return 'with a code you approved on another device';
		case 'new_device_link':
			return 'with a new-device link';
		case 'admin_link':
			return 'with a login link a server administrator made';
		case 'bot':
			return 'as a bot';
		default:
			return 'in a browser';
	}
}

const message = plainText;

/** How long the start waits for this device's status before it goes on as after a failure. */
const STATUS_WAIT_MS = 5_000;

/** Why nothing is sent in an encrypted chat, or in the call there. */
export function refusedText(e: Extract<BackendEvent, { type: 'signin.refused' }>): string {
	const silent = e.inCall ? ' Your call sends no sound or picture until then.' : '';
	if (e.reason === 'not_in_dm') {
		return `${e.userId} is in the encrypted group of a DM without being in the DM. Nothing is sent there until they are removed.${silent}`;
	}
	if (e.reason === 'not_member') {
		return `${e.userId} can read encrypted chats of a community, but the server says they are not a member. Nothing is sent there until they are removed.${silent}`;
	}
	if (e.reason === 'unchecked') {
		return `Cannot check ${e.userId}'s device, their server does not answer. Nothing is sent there until it does.${silent}`;
	}
	return (
		(e.mine
			? 'A sign-in on your account that you did not approve is in an encrypted chat. Nothing is sent there until you approve it or it is removed. Check your devices in the settings.'
			: `${e.userId} has a device in an encrypted chat that they did not approve. Nothing is sent there until they approve it or it is removed.`) + silent
	);
}

/** The line in a chat in which nothing can be sent: why, and what can be done. */
export function heldLine({ userId, mine, reason }: Held): string {
	const why = {
		unapproved: mine
			? `A sign-in on your account (${userId}) that you did not approve can read it. Approve or remove it in the settings`
			: `${userId} has a device here that they did not approve. Sending works again when ${userId} approves or removes it`,
		not_in_dm: `${userId} can read this direct message without being part of it. Sending works again when they are removed; if it stays, do not use this chat`,
		not_member: `${userId} can read it, but the server says they are not a member. Sending works again when they are removed; if it stays, tell an admin of the community`,
		unchecked: `${userId}'s server does not answer, so their device cannot be checked. Sending works again when it does`
	}[reason];
	return `Nothing can be sent here. ${why}.`;
}

/** The approval state of the app and what the user does with it. `ui` may be a reactive proxy:
 * every change goes through it. */
export class ApprovalFlow {
	/** Counts the comparisons, so that a stopped one drops what it still hears. */
	private comparison = 0;
	/** Counts what events said of this device, which is newer than an answer still on its way. */
	private changes = 0;

	constructor(
		private backend: Backend,
		public ui: ApprovalUi,
		private toast: (text: string) => void,
		/** What a notice calls the chats with these ids, if any. */
		private chatName: (conversations: Id[]) => string | undefined = () => undefined
	) {}

	/** What a signed-in app asks at start: its own approval, the sign-ins that wait, and on a
	 * waiting device the key backup. `known` is called as soon as the approval is in, has failed or
	 * takes too long; an answer that comes later is still taken. */
	async load(known: () => void = () => {}): Promise<void> {
		const signIns = this.backend.waitingSignIns().catch(() => [] as SignInNotice[]);
		const before = this.changes;
		let late = false;
		const fail = (why: string) => this.toast(`Could not check this device: ${why}`);
		const timer = setTimeout(() => {
			late = true;
			fail('the server does not answer');
			known();
		}, STATUS_WAIT_MS);
		const state = await this.backend.approvalStatus().catch((e) => {
			if (!late) fail(message(e));
			return null;
		});
		clearTimeout(timer);
		if (state && this.changes === before) this.ui.state = state;
		known();
		// A sign-in announced meanwhile is newer than those listed: it stays on top.
		for (const n of await signIns) this.addNotice(n, true);
		if (this.ui.state !== 'approved') {
			this.ui.backup = await this.backend.backupStatus().catch(() => null);
		}
	}

	/** A backend event about approvals; others are ignored. */
	event(e: BackendEvent): void {
		switch (e.type) {
			case 'signin.new':
				this.addNotice(e.notice);
				break;
			case 'signin.refused':
				const chat = this.chatName(e.conversations);
				this.toast(chat ? `${chat}: ${refusedText(e)}` : refusedText(e));
				break;
			case 'signin.approved':
				this.markApproved(e.session);
				break;
			case 'approval.code':
				this.ui.ownCode = e.code;
				break;
			case 'approval.changed':
				this.changes++;
				this.ui.state = e.approval;
				if (e.approval === 'approved') this.approved();
				break;
		}
	}

	private approved() {
		this.ui.state = 'approved';
		this.ui.error = null;
		this.ui.ownCode = null;
		this.ui.freshArmed = false;
	}

	private addNotice(n: SignInNotice, older = false) {
		const old = this.ui.notices.find((x) => x.session === n.session);
		if (old) old.approved ||= n.approved;
		else if (older) this.ui.notices.push(n);
		else this.ui.notices.unshift(n);
	}

	private markApproved(session: Id) {
		this.stopComparing(session);
		for (const n of this.ui.notices) if (n.session === session) n.approved = true;
		delete this.ui.codes[session];
	}

	/** "Approve": first the code to compare (harmony-chat §4.2.7). The notice can come a moment
	 * before the new device has asked, so that answer, and no other, is tried again. */
	async compare(session: Id): Promise<void> {
		if (this.ui.busy || this.ui.comparing) return;
		const run = ++this.comparison;
		this.ui.comparing = session;
		let until: number | undefined;
		while (run === this.comparison) {
			try {
				const code = await this.backend.startVerification(session);
				if (run === this.comparison) this.ui.codes[session] = code;
				break;
			} catch (e) {
				if (run !== this.comparison) break;
				if (!message(e).includes(NOT_ASKED)) {
					this.toast(message(e));
					break;
				}
				until ??= Date.now() + RETRY_FOR_MS;
				if (Date.now() >= until) {
					this.toast(NOT_READY);
					break;
				}
				this.ui.waiting = true;
				await new Promise((r) => setTimeout(r, RETRY_EVERY_MS));
			}
		}
		if (run === this.comparison) this.stopComparing(session);
	}

	/** Ends the comparison with `session`, or whichever is going on. */
	stopComparing(session = this.ui.comparing): void {
		if (session === null || this.ui.comparing !== session) return;
		this.comparison++;
		this.ui.comparing = null;
		this.ui.waiting = false;
	}

	/** "It matches, approve": only after the codes were compared. */
	async approve(session: Id): Promise<void> {
		if (this.ui.busy || !(session in this.ui.codes)) return;
		this.ui.busy = true;
		try {
			await this.backend.approveDevice(session);
			this.markApproved(session);
		} catch (e) {
			this.toast(message(e));
		} finally {
			this.ui.busy = false;
		}
	}

	async notMe(session: Id): Promise<void> {
		this.stopComparing(session);
		this.ui.busy = true;
		try {
			await this.backend.rejectSignIn(session);
			this.ui.notices = this.ui.notices.filter((n) => n.session !== session);
		} catch (e) {
			this.toast(message(e));
		} finally {
			this.ui.busy = false;
		}
	}

	dismiss(session: Id): void {
		this.stopComparing(session);
		this.ui.notices = this.ui.notices.filter((n) => n.session !== session);
		delete this.ui.codes[session];
	}

	private async restore(run: () => Promise<void>): Promise<void> {
		this.ui.busy = true;
		this.ui.error = null;
		try {
			await run();
			this.approved();
		} catch (e) {
			this.ui.error = message(e);
		} finally {
			this.ui.busy = false;
		}
	}

	async useRecovery(): Promise<void> {
		const code = this.ui.recovery.trim();
		if (!code || this.ui.busy) return;
		await this.restore(async () => {
			await this.backend.approveWithRecoveryCode(code);
			this.ui.recovery = '';
		});
	}

	async usePasskey(): Promise<void> {
		if (this.ui.busy) return;
		await this.restore(() => this.backend.approveWithPasskey());
	}

	/** "Start fresh to be safe" on an approved device, after its dialog; says whether it did. */
	async confirmFresh(): Promise<boolean> {
		if (this.ui.busy) return false;
		await this.restore(() => this.backend.startFresh());
		return !this.ui.error;
	}

	async startFresh(): Promise<void> {
		if (this.ui.busy) return;
		if (!this.ui.freshArmed) {
			this.ui.freshArmed = true;
			return;
		}
		await this.restore(() => this.backend.startFresh());
		this.ui.freshArmed = false;
	}
}
