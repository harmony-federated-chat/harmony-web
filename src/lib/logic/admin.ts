// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Settings, Administration (desktop `account.rs`, the administration part): users, signup links and
 * server settings, for server administrators. The sensitive changes (disable, make or remove an
 * administrator, delete, passkeys, sessions) are confirmed twice here and go through the step-up
 * in the backend. Widget: `AdminSection.svelte`.
 */

import type { Backend } from '../backend/backend';
import type { AdminSettings, AdminUser, AdminUserDetail, SignupLinkInfo } from '../backend/types';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A link shown right after it was made. */
export interface ShownAdminLink {
	url: string;
	/** Who it signs in, for the title. */
	who: string;
	/** The code, when it has one. */
	code?: string;
	/** A signup link rather than a login link of a user. */
	signup?: boolean;
}

export interface AdminUi {
	search: string;
	users: AdminUser[] | null;
	selected: AdminUserDetail | null;
	/** The edit fields of the selected user: display name, email. */
	edit: [string, string];
	/** The new user: username, email, display name. */
	newUser: [string, string, string];
	signupLinks: SignupLinkInfo[] | null;
	settings: AdminSettings | null;
	/** The allowlist text field of the settings. */
	allowDraft: string;
	link: ShownAdminLink | null;
	armed: string | null;
	busy: boolean;
	notice: string | null;
}

export const initialAdmin = (): AdminUi => ({
	search: '',
	users: null,
	selected: null,
	edit: ['', ''],
	newUser: ['', '', ''],
	signupLinks: null,
	settings: null,
	allowDraft: '',
	link: null,
	armed: null,
	busy: false,
	notice: null
});

/** What the flow needs from the page. */
export interface AdminHooks {
	/** The username of the signed-in account. */
	me(): string | null;
	/** The signed-in account removed its own administrator status. */
	demoted(): void;
}

/** Signup links last a week and work once, as on the desktop. */
export const SIGNUP_HOURS = 168;
export const SIGNUP_USES = 1;

export class AdminFlow {
	constructor(
		private backend: Backend,
		public ui: AdminUi,
		private hooks: AdminHooks
	) {}

	/** Loads the lists when the tab opens. */
	async load(): Promise<void> {
		await Promise.all([this.loadUsers(), this.loadLinks(), this.loadSettings()]);
	}

	private async guard<T>(what: () => Promise<T>, fail = (e: string) => e): Promise<T | undefined> {
		try {
			return await what();
		} catch (e) {
			this.ui.notice = fail(message(e));
			return undefined;
		}
	}

	async loadUsers(): Promise<void> {
		const list = await this.guard(() => this.backend.adminUsers(this.ui.search));
		if (list) this.ui.users = list;
	}

	async loadLinks(): Promise<void> {
		const list = await this.guard(() => this.backend.adminSignupLinks());
		if (list) this.ui.signupLinks = list;
	}

	async loadSettings(): Promise<void> {
		const s = await this.guard(() => this.backend.adminSettings());
		if (s) this.setSettings(s);
	}

	private setSettings(s: AdminSettings) {
		this.ui.settings = s;
		this.ui.allowDraft = s.foreignAllow;
	}

	async search(q: string): Promise<void> {
		this.ui.search = q;
		await this.loadUsers();
	}

	async select(id: string): Promise<void> {
		this.ui.armed = null;
		this.ui.link = null;
		const d = await this.guard(() => this.backend.adminUser(id));
		if (d) {
			this.ui.edit = [d.user.name, d.user.email];
			this.ui.selected = d;
		}
	}

	arm(what: string): void {
		this.ui.armed = what;
	}

	async createUser(): Promise<void> {
		const [username, email, name] = this.ui.newUser.map((s) => s.trim());
		if (!username) {
			this.ui.notice = 'Pick a username.';
			return;
		}
		this.ui.busy = true;
		const user = await this.guard(() => this.backend.adminCreateUser(username, email, name), (e) => `Could not create the user: ${e}`);
		this.ui.busy = false;
		if (!user) return;
		this.ui.newUser = ['', '', ''];
		this.ui.notice = `Created ${user.username}.`;
		await Promise.all([this.loadUsers(), this.select(user.id)]);
	}

	async saveUser(): Promise<void> {
		const sel = this.ui.selected;
		if (!sel) return;
		const user = await this.guard(() => this.backend.adminUpdateUser(sel.user.id, this.ui.edit[0], this.ui.edit[1]), (e) => `Not saved: ${e}`);
		if (!user) return;
		this.ui.notice = 'Saved.';
		await Promise.all([this.loadUsers(), this.select(user.id)]);
	}

	async setDisabled(id: string, disabled: boolean): Promise<void> {
		this.ui.armed = null;
		await this.change(() => this.backend.adminSetDisabled(id, disabled));
	}

	/** Makes the user an administrator or removes that; on yourself that closes the panel. */
	async setAdmin(id: string, admin: boolean): Promise<void> {
		this.ui.armed = null;
		const sel = this.ui.selected;
		const mine = !!sel && sel.user.username === this.hooks.me();
		this.ui.notice = admin ? 'Making them a server administrator...' : 'Removing server administrator...';
		if (mine && !admin) {
			const ok = await this.guard(() => this.backend.adminSetAdmin(id, admin), (e) => `Not changed: ${e}`);
			if (ok === undefined) return;
			Object.assign(this.ui, initialAdmin());
			this.hooks.demoted();
			return;
		}
		await this.change(() => this.backend.adminSetAdmin(id, admin));
	}

	async deleteUser(id: string): Promise<void> {
		this.ui.armed = null;
		this.ui.notice = 'Deleting...';
		const done = await this.guard(async () => (await this.backend.adminDeleteUser(id), true), (e) => `Not deleted: ${e}`);
		if (done) {
			this.ui.selected = null;
			this.ui.notice = 'Deleted.';
		}
		await this.loadUsers();
	}

	async userLink(id: string): Promise<void> {
		const link = await this.guard(() => this.backend.adminLoginLink(id), (e) => `Could not make a link: ${e}`);
		if (link) this.ui.link = { url: link.url, code: link.code, who: this.ui.selected?.user.name ?? '' };
	}

	async removePasskey(id: string, passkey: string): Promise<void> {
		this.ui.armed = null;
		await this.change(() => this.backend.adminRemovePasskey(id, passkey));
	}

	async revokeSessions(id: string, session: string | null): Promise<void> {
		this.ui.armed = null;
		await this.change(() => this.backend.adminRevokeSessions(id, session));
	}

	/** A change to the selected user: reload the list and the user. */
	private async change(what: () => Promise<unknown>): Promise<void> {
		const ok = await this.guard(async () => (await what(), true));
		this.ui.notice = ok ? null : this.ui.notice;
		const id = this.ui.selected?.user.id;
		await Promise.all([this.loadUsers(), id ? this.select(id) : Promise.resolve()]);
		// `select` forgets the link of the user, which is fine: it was for the state before.
	}

	async makeSignupLink(): Promise<void> {
		const made = await this.guard(() => this.backend.adminCreateSignupLink(SIGNUP_HOURS, SIGNUP_USES), (e) => `Could not make a link: ${e}`);
		if (made) this.ui.link = { url: made.url, who: 'a new person (signup link, one use, 7 days)', signup: true };
		await this.loadLinks();
	}

	async deleteSignupLink(id: string): Promise<void> {
		await this.guard(() => this.backend.adminDeleteSignupLink(id));
		await this.loadLinks();
	}

	hideLink(): void {
		this.ui.link = null;
	}

	private async saveSettings(change: (s: AdminSettings) => void): Promise<void> {
		if (!this.ui.settings) return;
		const next = { ...this.ui.settings };
		change(next);
		const s = await this.guard(() => this.backend.adminSetSettings(next));
		if (s) this.setSettings(s);
	}

	toggleSignups = () => this.saveSettings((s) => (s.signups = !s.signups));
	toggleLoginCodes = () => this.saveSettings((s) => (s.emailLoginCodes = !s.emailLoginCodes));
	cycleLocal = () => this.saveSettings((s) => (s.localCreation = s.localCreation === 'admins' ? 'everyone' : 'admins'));
	cycleForeign = () =>
		this.saveSettings((s) => (s.foreignCreation = s.foreignCreation === 'nobody' ? 'allowlist' : s.foreignCreation === 'allowlist' ? 'everyone' : 'nobody'));
	saveAllow = () => {
		const list = this.ui.allowDraft;
		return this.saveSettings((s) => (s.foreignAllow = list));
	};
}

/** The label of the "who may create communities" settings. */
export const localLabel = (v: string) => (v === 'admins' ? 'Only administrators' : 'Everyone');
export const foreignLabel = (v: string) => (v === 'everyone' ? 'Everyone' : v === 'allowlist' ? 'Only listed servers' : 'Nobody');

/** The warning under the armed administrator button. */
export function adminWarning(user: AdminUser, mine: boolean): string {
	if (user.isAdmin && mine)
		return 'This removes your own server administrator status. You lose this panel at once, and only another administrator can give it back.';
	if (user.isAdmin) return 'They lose access to this panel and to server administration.';
	return "They get full control over this server's users and settings. Only do this for people you trust.";
}

/** What the Sessions list says about a login link an administrator made for you. */
export function adminLinkNote(link: { used: boolean; expiresAt: number }, now: number): string {
	if (link.used) return 'someone signed in with it';
	return link.expiresAt < now ? 'expired unused' : 'not used yet';
}
