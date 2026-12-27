// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Backend } from '../backend/backend';
import type { OwnProfile, ProfileFields } from '../backend/types';
import { plainText } from '../logic/errors';

/** How long after "could not be checked" the profile is asked for again. */
const RETRY_MS = 10_000;
/** How long the question cannot be answered after its values changed under it. */
const SETTLE_MS = 1500;

/** The own profile, and the question about it. */
export class OwnProfileState {
	profile = $state.raw<OwnProfile | null>(null);
	/** The question is open. */
	asking = $state(false);
	busy = $state(false);
	error = $state<string | null>(null);
	/** The profile could not be loaded. */
	failed = $state(false);
	/** The values asked about have just changed: not read yet. */
	settling = $state(false);
	private settle: ReturnType<typeof setTimeout> | undefined;
	/** Raised by each save and by a sign-out: what was asked for before is out of date. */
	private generation = 0;
	/** Raised by news from the server: an answer asked for before it is older. */
	private news = 0;
	/** What was reported as seen, so that it is told once. */
	private told = '';
	private retried = false;
	private retry: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private backend: Backend,
		private changed: (now: OwnProfile, before: OwnProfile | null) => void,
		private account: () => string | null
	) {}

	/** Whether an answer asked for now has been overtaken: by a save, a sign-out or another account. */
	private overtaken(): () => boolean {
		const generation = this.generation;
		const account = this.account();
		return () => generation !== this.generation || account !== this.account();
	}

	/** As `overtaken`, and by news that came meanwhile, which is newer than the answer can be. */
	private outdated(): () => boolean {
		const overtaken = this.overtaken();
		const news = this.news;
		return () => overtaken() || news !== this.news;
	}

	/** News of the profile. */
	apply(now: OwnProfile) {
		this.news++;
		this.take(now);
	}

	private take(now: OwnProfile) {
		const before = this.profile;
		if (JSON.stringify(before) === JSON.stringify(now)) return;
		this.profile = now;
		this.failed = false;
		const asked = (p: OwnProfile) => JSON.stringify([p.displayName, p.fields, p.toConfirm]);
		if (this.asking && before && asked(before) !== asked(now)) {
			this.settling = true;
			clearTimeout(this.settle);
			this.settle = setTimeout(() => (this.settling = false), SETTLE_MS);
		}
		if (!now.toConfirm) this.asking = false;
		this.told = '';
		this.changed(now, before);
		// Right after a sign-out the question can come later than the first answer.
		if (now.unsure && !this.retried) {
			this.retried = true;
			const late = this.overtaken();
			this.retry = setTimeout(() => {
				const old = this.outdated();
				void this.backend.ownProfileShown({}).then((p) => late() || old() || this.take(p), () => {});
			}, RETRY_MS);
		}
	}

	reset() {
		clearTimeout(this.retry);
		clearTimeout(this.settle);
		this.generation++;
		this.profile = null;
		this.error = null;
		this.asking = this.retried = this.busy = this.failed = this.settling = false;
		this.told = '';
	}

	async load() {
		const late = this.outdated();
		try {
			const now = await this.backend.myProfile();
			if (!late()) this.take(now);
		} catch (e) {
			if (!late()) this.failed = true;
			throw e;
		}
	}

	shown(values: Partial<ProfileFields>) {
		const key = JSON.stringify(values);
		if (key === '{}' || key === this.told) return;
		this.told = key;
		const late = this.outdated();
		void this.backend.ownProfileShown(values).then(
			(p) => late() || this.take(p),
			() => late() || (this.told = '')
		);
	}

	/** Runs a change. */
	private async run(change: () => Promise<OwnProfile>): Promise<boolean> {
		this.generation++;
		const late = this.overtaken();
		this.busy = true;
		this.error = null;
		try {
			const now = await change();
			if (!late()) this.take(now);
			return true;
		} catch (e) {
			if (late()) return false;
			if (!this.profile) this.failed = true;
			this.error = plainText(e);
			return false;
		} finally {
			if (!late()) this.busy = false;
		}
	}

	/** Saves what the user changed, and names nothing else: an open question stays open, and what
	 * another device changed stays. The core fills in the rest. */
	save(change: Partial<ProfileFields>): Promise<boolean> {
		return this.run(() => this.backend.saveProfile(change));
	}

	async confirm(): Promise<boolean> {
		const values = this.settling ? null : this.profile?.toConfirm;
		return values ? this.run(() => this.backend.confirmProfile(values)) : false;
	}
}
