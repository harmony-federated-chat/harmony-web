// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Moving the account (desktop `account.rs`, `MoveState`; Settings, Account): "Move my account"
 * on the old account, "Finish a move to this account" on the new one. Widget: `MoveDialog.svelte`.
 */

import type { Backend } from '../backend/backend';

export const MOVE_TEXTS = {
	finishTitle: 'Finish a move to this account',
	finishBody:
		'Use this when you started moving another of your accounts here. Enter that old account. Your old server then points people to this account.',
	startTitle: 'Move my account',
	startBody:
		'Moving means starting over on another server with a new account, and telling this server about it. Create the new account first, then enter its address.',
	startSteps:
		'What happens: your browser asks to confirm it is you; a copy of your data is saved as a file; this server is asked to send people who look you up to the new account. Then you sign in as the new account and choose Finish a move.',
	startNot:
		"What does not happen: your old account is not deleted, and your messages stay where they are, still encrypted (they can't be moved). You can delete the old account yourself afterwards."
};

export interface MoveUi {
	/** The dialog is open, for starting (`false`) or for finishing (`true`) a move. */
	open: boolean;
	finish: boolean;
	input: string;
	confirmed: boolean;
	busy: boolean;
	error: string | null;
}

export const initialMove = (): MoveUi => ({ open: false, finish: false, input: '', confirmed: false, busy: false, error: null });

/** `name@server`, with an optional `:port`. The server checks the rest. */
export const isAddress = (s: string): boolean => /^[^@\s]+@[^@\s]+$/.test(s.trim());

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface MoveHooks {
	/** The result text, shown under the account section. */
	done(text: string): void;
	/** Gives the user the data file of a started move. */
	save(name: string, blob: Blob): void;
}

export class MoveFlow {
	constructor(
		private backend: Backend,
		public ui: MoveUi,
		private hooks: MoveHooks
	) {}

	open(finish: boolean): void {
		Object.assign(this.ui, { ...initialMove(), open: true, finish });
	}

	close(): void {
		this.ui.open = false;
	}

	input(v: string): void {
		this.ui.input = v;
		this.ui.error = null;
	}

	/** Whether the button works: an address, and for a start the tick. */
	get ready(): boolean {
		return !this.ui.busy && this.ui.input.trim() !== '' && (this.ui.finish || this.ui.confirmed);
	}

	async submit(): Promise<void> {
		const ui = this.ui;
		if (ui.busy || (!ui.finish && !ui.confirmed)) return;
		const address = ui.input.trim();
		if (!isAddress(address)) {
			ui.error = 'Enter an address like name@server.example.';
			return;
		}
		ui.busy = true;
		ui.error = null;
		try {
			let text: string;
			if (ui.finish) {
				text = await this.backend.finishAccountMove(address);
			} else {
				const started = await this.backend.startAccountMove(address);
				this.hooks.save(started.archive.name, started.archive.blob);
				text = started.message;
			}
			ui.open = false;
			this.hooks.done(text);
		} catch (e) {
			ui.error = message(e);
		}
		ui.busy = false;
	}
}
