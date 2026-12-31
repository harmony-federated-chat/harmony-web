// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Moving the account (desktop `account.rs`, `MoveState`; Settings, Account) in short steps: "Move
 * my account" on the old account (address, confirm, what is left), "Finish a move" on the new one
 * (address, result, with the communities that came along). Widget: `MoveDialog.svelte`.
 */

import { plainText } from './errors';
import type { Backend, Brought } from '../backend/backend';

export const MOVE_TEXTS = {
	startTitle: 'Move my account',
	finishTitle: 'Finish a move',
	newQuestion: 'What is your new account?',
	newHint: 'Make it on the other server first.',
	willFind: 'People who look you up find your new account',
	willGetFile: 'You get a file with a copy of your data',
	willBring: 'Your communities and roles move to it',
	olderMessages: "Older messages can't be read from the new account yet",
	confirming: 'Confirm it is you in the browser…',
	confirmNew: 'Now confirm from your new account',
	moved: 'You have moved',
	oldQuestion: 'Which account are you moving from?'
};

/** An old server wants proof from the key of every device. */
export const OTHER_DEVICES = 'This server needs your other devices signed out first. Sign them out in Settings, then try again.';

/** No community takes a move that a device which is not approved started. */
export const NOT_APPROVED = 'Approve this device first, or start the move from another device.';

/** After a "Try again" that changed nothing for the better. */
export const STILL_NO_ANSWER = 'Still no answer. Try again later.';

/** What to say about the communities of a finished move; only what applies. */
export function broughtLines({ moved, failed, refused, restart }: Brought): string[] {
	const lines: string[] = [];
	if (moved > 0) lines.push(`${moved} ${moved === 1 ? 'community' : 'communities'} came along`);
	if (failed.length > 0) lines.push(`Could not reach: ${failed.join(', ')}`);
	if (refused > 0) lines.push("Some communities don't let your new server in");
	if (restart) lines.push('Start the move again from your old account, then finish it here.');
	return lines;
}

/** Why a move failed, without codes, statuses or certificate numbers. */
export function moveError(e: unknown): string {
	const text = plainText(e);
	if (/key trial for certificate/i.test(text)) return OTHER_DEVICES;
	const detail = /^the server answered \d{3}: (.+)$/i.exec(text)?.[1];
	return detail ? `${detail[0].toUpperCase()}${detail.slice(1).replace(/\.$/, '')}.` : text;
}

export interface MoveUi {
	/** The dialog is open, for starting (`false`) or for finishing (`true`) a move. */
	open: boolean;
	finish: boolean;
	/** From 1: three steps to start a move, two to finish one. */
	step: number;
	/** The other account's address; kept when going back. */
	input: string;
	busy: boolean;
	error: string | null;
	/** Both sides have confirmed. */
	active: boolean;
	/** Where the new account finishes a started move; `null` when it is not known. */
	link: string | null;
	/** Opened by such a link: the old address is filled in. */
	linked: boolean;
	/** The account the link is for, else ''. */
	as: string;
	/** What came along, once a move is finished. */
	brought: Brought | null;
	/** The last "Try again" did not reach everything either. */
	stillFailed: boolean;
}

export const initialMove = (): MoveUi => ({ open: false, finish: false, step: 1, input: '', busy: false, error: null, active: false, link: null, linked: false, as: '', brought: null, stillFailed: false });

/** `name@server`, with an optional `:port`. The server checks the rest. */
export const isAddress = (s: string): boolean => /^[^@\s]+@[^@\s]+$/.test(s.trim());

/** What a link to "Finish a move" asks for (`/settings?finish-move=…&as=…`); only addresses. */
export function finishMoveParams(params: URLSearchParams): { old: string; as: string } | null {
	const read = (name: string) => {
		const value = params.get(name)?.trim() ?? '';
		return isAddress(value) ? value : '';
	};
	const old = read('finish-move');
	return old ? { old, as: read('as') } : null;
}

/** Whether the link was for another account than the signed-in one. */
export const wrongAccount = (ui: MoveUi, me: string): boolean => ui.finish && ui.as !== '' && ui.as.toLowerCase() !== me.toLowerCase();

export interface MoveHooks {
	/** Gives the user the data file of a started move. */
	save(name: string, blob: Blob): void;
	/** The signed-in account's address. */
	me(): string;
	/** Loads the communities again, after some have come along. */
	reload(): void;
}

export class MoveFlow {
	/** Counts the dialogs opened and closed: a late answer belongs to the one that asked. */
	private turn = 0;

	constructor(
		private backend: Backend,
		public ui: MoveUi,
		private hooks: MoveHooks
	) {}

	open(finish: boolean): void {
		this.turn++;
		Object.assign(this.ui, { ...initialMove(), open: true, finish });
	}

	/** From a link: the field is filled in, the person still confirms. */
	openFinish(old: string, as: string): void {
		this.open(true);
		Object.assign(this.ui, { input: old, as, linked: true });
	}

	close(): void {
		this.turn++;
		this.ui.open = false;
		this.ui.busy = false;
	}

	input(v: string): void {
		this.ui.input = v;
		this.ui.error = null;
	}

	/** Whether the step's button works. */
	get ready(): boolean {
		if (this.ui.busy || wrongAccount(this.ui, this.hooks.me())) return false;
		return this.ui.step > 1 || this.ui.input.trim() !== '';
	}

	back(): void {
		if (this.ui.busy || this.ui.finish || this.ui.step !== 2) return;
		this.ui.step = 1;
		this.ui.error = null;
	}

	/** The button of the step, also Enter. */
	async next(): Promise<void> {
		const ui = this.ui;
		if (ui.busy) return;
		if (ui.step === (ui.finish ? 2 : 3)) return this.close();
		if (wrongAccount(ui, this.hooks.me())) return;
		const address = ui.input.trim();
		if (ui.step === 1) {
			if (!isAddress(address)) {
				ui.error = 'Enter an address like name@server.example.';
				return;
			}
			ui.input = address;
			if (!ui.finish) {
				ui.step = 2;
				return;
			}
		}
		const { finish, turn } = { finish: ui.finish, turn: this.turn };
		ui.busy = true;
		ui.error = null;
		try {
			let active: boolean;
			let link: string | null = null;
			let brought: Brought | null = null;
			if (finish) {
				({ active } = await this.backend.finishAccountMove(address));
				if (active) brought = await this.bring(address);
			} else {
				// A provider that cannot say does not stop the move: starting it then says why.
				if ((await this.backend.approvalStatus().catch(() => 'approved')) !== 'approved') throw new Error(NOT_APPROVED);
				const started = await this.backend.startAccountMove(address);
				this.hooks.save(started.archive.name, started.archive.blob);
				active = started.active;
				// Without the link the steps are written out: the move has gone through either way.
				if (!active) link = await this.backend.finishMoveLink(address).catch(() => null);
			}
			// Closed while waiting: it has happened all the same, so say what is left.
			if (turn !== this.turn && ui.open) return;
			Object.assign(ui, { open: true, finish, step: finish ? 2 : 3, input: address, busy: false, error: null, active, link, brought });
		} catch (e) {
			if (turn !== this.turn) return;
			ui.busy = false;
			ui.error = moveError(e);
		}
	}

	/** Runs "Finish a move" again, for what could not be brought the first time. */
	async retry(): Promise<void> {
		const ui = this.ui;
		if (ui.busy || !ui.finish || !ui.brought) return;
		const { turn } = this;
		const before = ui.brought;
		ui.busy = true;
		ui.stillFailed = false;
		try {
			const { active } = await this.backend.finishAccountMove(ui.input);
			if (!active) return;
			const now = await this.bring(ui.input);
			if (turn !== this.turn) return;
			ui.brought = { ...now, moved: before.moved + now.moved };
			ui.stillFailed = now.failed.length > 0;
		} catch (e) {
			// The move is done; what was not reached still stands there.
			console.warn('trying the move again failed', e);
			if (turn === this.turn) ui.stillFailed = true;
		} finally {
			if (turn === this.turn) ui.busy = false;
		}
	}

	/** Never fails: by now the move is confirmed, whatever becomes of the communities. */
	private async bring(old: string): Promise<Brought> {
		try {
			return await this.backend.bringCommunities(old);
		} catch (e) {
			console.warn('the communities did not come along', e);
			return { moved: 0, failed: [old.slice(old.indexOf('@') + 1)], refused: 0, restart: false };
		} finally {
			this.hooks.reload();
		}
	}
}
