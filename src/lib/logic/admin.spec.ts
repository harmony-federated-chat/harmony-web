// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's administration tests (`account.rs`), for the web.
import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import type { AdminSettings, AdminUser, AdminUserDetail } from '../backend/types';
import { AdminFlow, adminWarning, foreignLabel, initialAdmin, localLabel } from './admin';

const user = (o: Partial<AdminUser> = {}): AdminUser => ({ id: 'u0', username: 'sam', name: 'Sam', email: 's@x', isAdmin: true, adminByConfig: false, disabled: false, ...o });
const detail = (u = user()): AdminUserDetail => ({ user: u, passkeys: [], sessions: [] });
const settings = (): AdminSettings => ({ signups: true, emailLoginCodes: false, smtpConfigured: false, localCreation: 'admins', foreignCreation: 'nobody', foreignAllow: '' });

function setup(calls: Record<string, (...a: never[]) => Promise<unknown>> = {}) {
	const backend = {
		adminUsers: async () => [user()],
		adminUser: async () => detail(),
		adminSignupLinks: async () => [],
		adminSettings: async () => settings(),
		...calls
	} as unknown as Backend;
	let demoted = 0;
	const flow = new AdminFlow(backend, initialAdmin(), { me: () => 'sam', demoted: () => void demoted++ });
	return { flow, ui: flow.ui, demoted: () => demoted };
}

describe('administration', () => {
	it('removing your own admin closes the panel, changing another keeps it', async () => {
		const { flow, ui, demoted } = setup({ adminSetAdmin: async () => user() });
		await flow.select('u0');
		flow.arm('adm:u0');
		await flow.setAdmin('u0', false);
		expect(ui.armed).toBeNull();
		expect(demoted()).toBe(1);
		expect(ui.selected).toBeNull();

		const other = setup({ adminUser: async () => detail(user({ id: 'u1', username: 'bob' })), adminSetAdmin: async () => user() });
		await other.flow.select('u1');
		await other.flow.setAdmin('u1', false);
		expect(other.demoted()).toBe(0);
		expect(other.ui.selected?.user.id).toBe('u1');
	});

	it('a refused self-demotion keeps the panel and says why', async () => {
		const { flow, ui, demoted } = setup({ adminSetAdmin: async () => Promise.reject(new Error('no')) });
		await flow.select('u0');
		await flow.setAdmin('u0', false);
		expect(demoted()).toBe(0);
		expect(ui.notice).toBe('Not changed: no');
		expect(ui.selected).not.toBeNull();
	});

	it('a signup link is shown once made and the list reloads', async () => {
		let hours = 0;
		let uses = 0;
		const { flow, ui } = setup({
			adminCreateSignupLink: async (h: never, u: never) => ((hours = h), (uses = u), { id: 'l1', url: 'http://x/signup/1', expires: '', usesLeft: 1 })
		});
		await flow.makeSignupLink();
		expect([hours, uses]).toEqual([168, 1]);
		expect(ui.link?.url).toBe('http://x/signup/1');
		flow.hideLink();
		expect(ui.link).toBeNull();
	});

	it('deleting a signup link reloads the list', async () => {
		let deleted = '';
		const { flow } = setup({ adminDeleteSignupLink: async (id: never) => void (deleted = id) });
		await flow.deleteSignupLink('l1');
		expect(deleted).toBe('l1');
	});

	it('settings cycle and save', async () => {
		let sent: AdminSettings | null = null;
		const { flow, ui } = setup({ adminSetSettings: async (s: never) => (sent = s) });
		await flow.loadSettings();
		await flow.cycleLocal();
		expect(sent!.localCreation).toBe('everyone');
		expect(ui.settings?.localCreation).toBe('everyone');
		await flow.toggleSignups();
		expect(sent!.signups).toBe(false);
		await flow.cycleForeign();
		expect(sent!.foreignCreation).toBe('allowlist');
		ui.allowDraft = 'a.example';
		await flow.saveAllow();
		expect(sent!.foreignAllow).toBe('a.example');
	});

	it('a new user needs a username, then is selected', async () => {
		let made: unknown[] = [];
		const { flow, ui } = setup({ adminCreateUser: async (...a: never[]) => ((made = a), user({ id: 'u9', username: 'new' })) });
		await flow.createUser();
		expect(made).toEqual([]);
		expect(ui.notice).toBe('Pick a username.');
		ui.newUser = [' new ', 'n@x', 'New'];
		await flow.createUser();
		expect(made).toEqual(['new', 'n@x', 'New']);
		expect(ui.notice).toBe('Created new.');
		expect(ui.newUser).toEqual(['', '', '']);
	});

	it('the words of the buttons and warnings', () => {
		expect(localLabel('admins')).toBe('Only administrators');
		expect(foreignLabel('allowlist')).toBe('Only listed servers');
		expect(foreignLabel('nobody')).toBe('Nobody');
		expect(adminWarning(user(), true)).toContain('your own');
		expect(adminWarning(user(), false)).toContain('lose access');
		expect(adminWarning(user({ isAdmin: false }), false)).toContain('full control');
	});
});

describe('login links of administrators', () => {
	it('says whether one was used, expired or is open', async () => {
		const { adminLinkNote } = await import('./admin');
		expect(adminLinkNote({ used: true, expiresAt: 0 }, 10)).toBe('someone signed in with it');
		expect(adminLinkNote({ used: false, expiresAt: 5 }, 10)).toBe('expired unused');
		expect(adminLinkNote({ used: false, expiresAt: 50 }, 10)).toBe('not used yet');
	});
});
