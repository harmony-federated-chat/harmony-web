// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The "Set status" dialog (desktop `app/status.rs`): opening, saving and clearing. The form is
 * in `status.ts`; the widget is `StatusDialog.svelte`. */

import { plainText } from './errors';
import { emptyForm, formFromStatus, noStatus, toStatus, type StatusForm, type UserStatus } from './status';

export interface StatusDialogUi {
	open: boolean;
	form: StatusForm;
	busy: boolean;
	error: string | null;
}

export const initialStatusDialog = (): StatusDialogUi => ({ open: false, form: emptyForm(), busy: false, error: null });

export class StatusDialogFlow {
	constructor(
		public ui: StatusDialogUi,
		private send: (status: UserStatus) => Promise<unknown>,
		private now: () => number,
		/** The local UTC offset in minutes. */
		private offsetMin: () => number
	) {}

	open(current: UserStatus): void {
		Object.assign(this.ui, { open: true, form: formFromStatus(current), busy: false, error: null });
	}

	async save(): Promise<void> {
		if (this.ui.busy) return;
		const status = toStatus(this.ui.form, this.now(), this.offsetMin());
		if ('error' in status) {
			this.ui.error = status.error;
			return;
		}
		await this.submit(status);
	}

	async clear(): Promise<void> {
		if (this.ui.busy) return;
		this.ui.form = emptyForm();
		await this.submit(noStatus());
	}

	private async submit(status: UserStatus): Promise<void> {
		this.ui.busy = true;
		this.ui.error = null;
		try {
			await this.send(status);
			this.ui.open = false;
		} catch (e) {
			this.ui.error = plainText(e);
		}
		this.ui.busy = false;
	}
}
