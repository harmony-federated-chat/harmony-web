// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The "Create a community" dialog (desktop `view/dialog/community.rs`, `account.rs`): where the
 * community lives ("On my server" or "Another server"), the check of that server, and the notice
 * about who hosts it. */

import type { CreationCheck } from '../backend/types';

/** What the create dialog says about who hosts the community and what that means. `host` is empty
 * while it is not known yet. */
export function hostingNotice(host: string, isHome: boolean): string {
	host = host.trim();
	const risk = (who: string) =>
		`Messages are end-to-end encrypted, but whoever runs ${who} controls who can join, so they could add themselves and read new messages.`;
	if (isHome) {
		return host
			? `Your server, ${host}, will host this community. ${risk(host)} That is you or the people who run it.`
			: `Your server will host this community. ${risk('your server')} That is you or the people who run it.`;
	}
	return host
		? `${host} will host this community. ${risk(host)} Only create communities on a server you trust.`
		: `The server you choose will host this community. ${risk('it')} Only create communities on a server you trust.`;
}

export class CreateCommunityForm {
	/** "Another server" instead of the home server. */
	other = $state(false);
	/** The typed domain of another server. */
	host = $state('');
	name = $state('');
	busy = $state(false);
	error = $state<string | null>(null);
	/** The home server's answer, asked when the dialog opens. */
	home = $state<CreationCheck | null>(null);
	/** The answer for a typed host. */
	checked = $state<{ host: string; check: CreationCheck } | null>(null);

	constructor(
		private ask: (host: string | null) => Promise<CreationCheck>,
		private create: (name: string, host: string | null) => Promise<unknown>
	) {}

	private get typed() {
		return this.host.trim().toLowerCase();
	}

	homeChecked(c: CreationCheck) {
		this.home = c;
	}

	setOther(other: boolean) {
		this.other = other;
		this.checked = null;
		this.host = '';
		this.error = null;
	}

	/** What the chosen place says about creating a community there. */
	get verdict(): CreationCheck | null {
		if (this.other) return this.checked && this.checked.host === this.typed ? this.checked.check : null;
		return this.home;
	}

	get blocked() {
		return !!this.verdict && !this.verdict.allowed;
	}

	/** The notice that is always shown: who hosts the community controls who can join. */
	get notice() {
		return this.other ? hostingNotice(this.typed, false) : hostingNotice(this.home?.host ?? '', true);
	}

	get canSubmit() {
		return !this.blocked && !this.busy && !!this.name.trim() && (!this.other || !!this.typed);
	}

	async check() {
		const host = this.typed;
		if (!host) return;
		const check = await this.ask(host).catch((e): CreationCheck => ({ allowed: false, note: e instanceof Error ? e.message : String(e), host }));
		this.checked = { host, check };
	}

	async submit() {
		if (this.busy || !this.name.trim()) return;
		this.busy = true;
		this.error = null;
		try {
			await this.create(this.name.trim(), this.other ? this.typed : null);
		} catch (e) {
			this.error = e instanceof Error ? e.message : String(e);
		} finally {
			this.busy = false;
		}
	}
}
