// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The previews of the invites linked in messages, kept in memory by server and code.

import type { InvitePreview } from '../backend/types';
import { inviteKey, type InviteRef } from './invite-card';

export type InviteState = { state: 'loading' } | { state: 'ok'; preview: InvitePreview } | { state: 'gone' } | { state: 'failed' };

export class InviteCache {
	private entries = $state<Record<string, InviteState>>({});

	constructor(private fetch: (code: string, host: string | null) => Promise<InvitePreview | null>) {}

	get(i: InviteRef): InviteState | undefined {
		return this.entries[inviteKey(i)];
	}

	/** Asks, unless the answer is there or on its way. `retry`: the person pressed "Try again". */
	async load(i: InviteRef, retry = false): Promise<void> {
		const key = inviteKey(i);
		const had = this.entries[key];
		if (had && !(retry && had.state === 'failed')) return;
		this.entries[key] = { state: 'loading' };
		const asked = this.entries[key];
		let got: InviteState;
		try {
			const preview = await this.fetch(i.code, i.host);
			got = preview ? { state: 'ok', preview } : { state: 'gone' };
		} catch {
			got = { state: 'failed' };
		}
		// An answer for before `clear` is dropped.
		if (this.entries[key] === asked) this.entries[key] = got;
	}

	/** A conversation is opened: what failed may be asked again. */
	newView() {
		for (const [key, e] of Object.entries(this.entries)) if (e.state === 'failed') delete this.entries[key];
	}

	clear() {
		this.entries = {};
	}
}
