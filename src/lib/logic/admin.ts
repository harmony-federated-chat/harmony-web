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
	/** A request is under way, perhaps waiting for a confirmation: no other is taken. */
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
	/** The user clicked last, which `ui.selected` follows once it has loaded. */
	private picked: string | null = null;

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

	/** Runs one request that changes something; while it is under way, others do nothing. */
	private async exclusive(run: () => Promise<void>): Promise<void> {
		if (this.ui.busy) return;
		this.ui.busy = true;
		try {
			await run();
		} finally {
			this.ui.busy = false;
		}
	}

	/** Whether the user `id` is the one on the screen, and no other is being loaded. */
	private shows(id: string): boolean {
		return this.ui.selected?.user.id === id && (this.picked ?? id) === id;
	}

	private confirm(what: string): void {
		this.ui.notice = `Confirm in your browser to ${what}.`;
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
		this.picked = id;
		const d = await this.guard(() => this.backend.adminUser(id));
		if (d) {
			this.ui.edit = [d.user.name, d.user.email];
			this.ui.selected = d;
		} else if (this.picked === id) {
			// The one on the screen stays the chosen one.
			this.picked = this.ui.selected?.user.id ?? null;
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
		await this.exclusive(async () => {
			const user = await this.guard(() => this.backend.adminCreateUser(username, email, name), (e) => `Could not create the user: ${e}`);
			if (!user) return;
			this.ui.newUser = ['', '', ''];
			this.ui.notice = `Created ${user.username}.`;
			await Promise.all([this.loadUsers(), this.select(user.id)]);
		});
	}

	async saveUser(): Promise<void> {
		const sel = this.ui.selected;
		if (!sel) return;
		await this.exclusive(async () => {
			const [name, email] = this.ui.edit;
			// Only a new address is confirmed; the server ignores case.
			if (email.trim().toLowerCase() !== sel.user.email.toLowerCase()) this.confirm('save the new email address');
			else this.ui.notice = null;
			const user = await this.guard(() => this.backend.adminUpdateUser(sel.user.id, name, email), (e) => `Not saved: ${e}`);
			if (!user) return;
			this.ui.notice = 'Saved.';
			// Selecting the saved user again would throw away what was typed for another one.
			await Promise.all([this.loadUsers(), this.shows(user.id) ? this.select(user.id) : Promise.resolve()]);
		});
	}

	async setDisabled(id: string, disabled: boolean): Promise<void> {
		this.ui.armed = null;
		await this.exclusive(async () => {
			if (disabled) this.confirm('disable the account');
			await this.change(() => this.backend.adminSetDisabled(id, disabled));
		});
	}

	/** Makes the user an administrator or removes that; on yourself that closes the panel. */
	async setAdmin(id: string, admin: boolean): Promise<void> {
		this.ui.armed = null;
		await this.exclusive(async () => {
			const sel = this.ui.selected;
			const mine = !!sel && sel.user.username === this.hooks.me();
			if (admin) this.confirm('make them a server administrator');
			else this.ui.notice = 'Removing server administrator...';
			if (mine && !admin) {
				const ok = await this.guard(() => this.backend.adminSetAdmin(id, admin), (e) => `Not changed: ${e}`);
				if (ok === undefined) return;
				Object.assign(this.ui, initialAdmin());
				this.hooks.demoted();
				return;
			}
			await this.change(() => this.backend.adminSetAdmin(id, admin));
		});
	}

	async deleteUser(id: string): Promise<void> {
		this.ui.armed = null;
		await this.exclusive(async () => {
			this.confirm('delete the user');
			const done = await this.guard(async () => (await this.backend.adminDeleteUser(id), true), (e) => `Not deleted: ${e}`);
			if (done) {
				this.ui.selected = null;
				this.ui.notice = 'Deleted.';
			}
			await this.loadUsers();
		});
	}

	async userLink(id: string): Promise<void> {
		// The name as it was at the click: the confirmation takes as long as the person does.
		const who = this.ui.selected?.user.name ?? '';
		await this.exclusive(async () => {
			this.confirm('make a login link');
			const link = await this.guard(() => this.backend.adminLoginLink(id), (e) => `Could not make a link: ${e}`);
			if (!link) return;
			// Under another user's page it would be handed to the wrong person.
			if (!this.shows(id)) {
				this.ui.notice = `The login link for ${who} is not shown: somebody else is selected.`;
				return;
			}
			this.ui.notice = null;
			this.ui.link = { url: link.url, code: link.code, who };
		});
	}

	async removePasskey(id: string, passkey: string): Promise<void> {
		this.ui.armed = null;
		await this.exclusive(async () => {
			this.confirm('remove the passkey');
			await this.change(() => this.backend.adminRemovePasskey(id, passkey));
		});
	}

	async revokeSessions(id: string, session: string | null): Promise<void> {
		this.ui.armed = null;
		await this.exclusive(async () => {
			this.confirm('end the session');
			await this.change(() => this.backend.adminRevokeSessions(id, session));
		});
	}

	/** A change to the selected user: reload the list and the user. */
	private async change(what: () => Promise<unknown>): Promise<void> {
		const ok = await this.guard(async () => (await what(), true));
		this.ui.notice = ok ? null : this.ui.notice;
		const id = this.ui.selected && (this.picked ?? this.ui.selected.user.id);
		await Promise.all([this.loadUsers(), id ? this.select(id) : Promise.resolve()]);
		// `select` forgets the link of the user, which is fine: it was for the state before.
	}

	async makeSignupLink(): Promise<void> {
		await this.exclusive(async () => {
			const made = await this.guard(() => this.backend.adminCreateSignupLink(SIGNUP_HOURS, SIGNUP_USES), (e) => `Could not make a link: ${e}`);
			if (made) this.ui.link = { url: made.url, who: 'a new person (signup link, one use, 7 days)', signup: true };
			await this.loadLinks();
		});
	}

	async deleteSignupLink(id: string): Promise<void> {
		await this.exclusive(async () => {
			await this.guard(() => this.backend.adminDeleteSignupLink(id));
			await this.loadLinks();
		});
	}

	hideLink(): void {
		this.ui.link = null;
	}

	private async saveSettings(change: (s: AdminSettings) => void): Promise<void> {
		await this.exclusive(async () => {
			if (!this.ui.settings) return;
			const next = { ...this.ui.settings };
			change(next);
			const s = await this.guard(() => this.backend.adminSetSettings(next));
			if (s) this.setSettings(s);
		});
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

/** The chat address of the sign-in service's user `username`, on the server of the address `me`. */
export function chatAddress(username: string, me: string | undefined): string | undefined {
	const domain = me?.split('@')[1];
	return domain ? `${username.toLowerCase()}@${domain}` : undefined;
}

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
