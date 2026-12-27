// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Backend } from '../backend/backend';
import type { OwnProfile, ProfileFields } from '../backend/types';
import { plainText } from '../logic/errors';
import { CHANGED_NOTE, editValues } from '../logic/own-profile';

/** How long after "could not be checked" the profile is asked for again. */
const RETRY_MS = 10_000;

/** The own profile, and the question about it. */
export class OwnProfileState {
	profile = $state.raw<OwnProfile | null>(null);
	/** The question is open. */
	asking = $state(false);
	busy = $state(false);
	error = $state<string | null>(null);
	/** What was reported as seen, so that it is told once. */
	private told = '';
	private retried = false;
	private retry: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private backend: Backend,
		private changed: (now: OwnProfile, before: OwnProfile | null) => void
	) {}

	apply(now: OwnProfile) {
		const before = this.profile;
		if (JSON.stringify(before) === JSON.stringify(now)) return;
		this.profile = now;
		if (!now.toConfirm) this.asking = false;
		this.told = '';
		this.changed(now, before);
		// Right after a sign-out the question can come later than the first answer.
		if (now.unsure && !this.retried) {
			this.retried = true;
			this.retry = setTimeout(() => void this.backend.ownProfileShown({}).then((p) => this.apply(p), () => {}), RETRY_MS);
		}
	}

	reset() {
		clearTimeout(this.retry);
		this.profile = null;
		this.asking = this.retried = false;
		this.told = '';
	}

	async load() {
		this.apply(await this.backend.myProfile());
	}

	shown(values: Partial<ProfileFields>) {
		const key = JSON.stringify(values);
		if (key === '{}' || key === this.told) return;
		this.told = key;
		void this.backend.ownProfileShown(values).then(
			(p) => this.apply(p),
			() => (this.told = '')
		);
	}

	/** Runs a change; when another device was first, loads again and says so. */
	private async run(change: () => Promise<OwnProfile>): Promise<boolean> {
		this.busy = true;
		this.error = null;
		try {
			this.apply(await change());
			return true;
		} catch (e) {
			const stale = (e as { status?: number }).status === 409;
			if (stale) await this.load().catch(() => {});
			this.error = stale ? CHANGED_NOTE : plainText(e);
			return false;
		} finally {
			this.busy = false;
		}
	}

	async save(change: Partial<ProfileFields>): Promise<boolean> {
		if (!this.profile) await this.load().catch(() => {});
		const own = this.profile;
		if (!own) {
			this.error = 'Your profile could not be loaded. Try again.';
			return false;
		}
		return this.run(() => this.backend.saveProfile(editValues(own, change)));
	}

	async confirm(): Promise<boolean> {
		const values = this.profile?.toConfirm;
		return values ? this.run(() => this.backend.confirmProfile(values)) : false;
	}
}
