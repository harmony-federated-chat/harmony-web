// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `account.rs` tests (own account part), for the web.
import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import type { AccessLink } from '../backend/types';
import { AccountFlow, initialAccount } from './account';

const link = (): AccessLink => ({ url: 'http://id/lc/abc123', code: 'abc123', expiresAt: 0 });

type Calls = Partial<Record<keyof Backend, (...args: never[]) => Promise<unknown>>>;

function setup(calls: Calls = {}, popupsBlocked = false) {
	const toasts: string[] = [];
	const saved: string[] = [];
	const opened: string[] = [];
	let signedOut = 0;
	const flow = new AccountFlow(calls as unknown as Backend, initialAccount(), {
		toast: (t) => void toasts.push(t),
		save: (name) => void saved.push(name),
		open: (url) => (opened.push(url), !popupsBlocked),
		signOut: async () => void signedOut++
	});
	return { flow, ui: flow.ui, toasts, saved, opened, signedOut: () => signedOut };
}

describe('own account', () => {
	it('the warning comes first and makes no code', async () => {
		let made = 0;
		const { flow, ui } = setup({ newDeviceLink: async () => (made++, link()) });
		flow.newDevice();
		expect(ui.confirmingDevice).toBe(true);
		expect(ui.link).toBeNull();
		flow.cancelNewDevice();
		expect(ui.confirmingDevice || ui.busy).toBe(false);
		expect(made).toBe(0);
	});

	it('confirming makes the code and only then', async () => {
		let made = 0;
		const { flow, ui } = setup({ newDeviceLink: async () => (made++, link()) });
		await flow.confirmNewDevice();
		expect(made, 'a stray confirm does nothing').toBe(0);
		flow.newDevice();
		const done = flow.confirmNewDevice();
		expect(ui.busy && !ui.confirmingDevice).toBe(true);
		await done;
		expect(made).toBe(1);
		expect(ui.link).toEqual(link());
		expect(ui.busy).toBe(false);
	});

	it('a failed code is reported', async () => {
		const { flow, ui } = setup({ newDeviceLink: async () => Promise.reject(new Error('down')) });
		flow.newDevice();
		await flow.confirmNewDevice();
		expect(ui.link).toBeNull();
		expect(ui.notice).toBe('Could not make a link: down');
	});

	it('hiding the code drops it and cancels it at the server', async () => {
		const cancelled: string[] = [];
		const { flow, ui } = setup({ cancelNewDeviceLink: async (c: string) => void cancelled.push(c) });
		ui.link = link();
		await flow.hideLink();
		expect(ui.link).toBeNull();
		expect(cancelled).toEqual(['abc123']);
	});

	it('a failed cancel is reported', async () => {
		const { flow, ui } = setup({ cancelNewDeviceLink: async () => Promise.reject(new Error('down')) });
		ui.link = link();
		await flow.hideLink();
		expect(ui.notice).toContain('expires');
		expect(ui.notice).toContain('down');
	});

	it('copying the link warns in a toast', () => {
		const { flow, toasts } = setup();
		flow.copyLink('http://id/lc/x');
		expect(toasts[0]).toContain("Don't share");
	});

	it('exporting data reports the file it saved, and an error', async () => {
		const blob = new Blob(['x']);
		let fail = false;
		const { flow, ui, saved } = setup({
			exportMyData: async () => (fail ? Promise.reject(new Error('no')) : { name: 'export1-a@b.test.zip', blob })
		});
		const run = flow.exportData();
		expect(ui.busy).toBe(true);
		await run;
		expect(ui.busy).toBe(false);
		expect(saved).toEqual(['export1-a@b.test.zip']);
		expect(ui.notice).toContain('export1-a@b.test.zip');
		fail = true;
		await flow.exportData();
		expect(ui.notice).toContain('no');
	});

	it('deleting the account needs the second click and then signs out', async () => {
		let deleted = 0;
		let fail = true;
		const { flow, ui, signedOut } = setup({
			deleteMyAccount: async () => (deleted++, fail ? Promise.reject(new Error('no')) : undefined)
		});
		await flow.deleteAccount();
		expect(deleted, 'nothing happens without arming first').toBe(0);
		flow.arm('delete-account');
		await flow.deleteAccount();
		expect(deleted).toBe(1);
		expect(ui.busy).toBe(false);
		expect(ui.notice).toContain('no');
		expect(signedOut()).toBe(0);
		fail = false;
		flow.arm('delete-account');
		await flow.deleteAccount();
		expect(signedOut()).toBe(1);
		expect(ui.armed).toBeNull();
	});

	it('saving the name and email says so, and reloads the account', async () => {
		const sent: string[] = [];
		let fail = false;
		const info = { username: 'sam', name: 'Sam', email: 's@x', isAdmin: false, passkeys: [] };
		const { flow, ui } = setup({
			accountInfo: async () => info,
			updateAccount: async (n: string, e: string) => {
				if (fail) throw new Error('taken');
				sent.push(`${n}|${e}`);
			}
		});
		await flow.load();
		expect([ui.name, ui.email]).toEqual(['Sam', 's@x']);
		ui.name = 'Sam B';
		await flow.saveProfile();
		expect(sent).toEqual(['Sam B|s@x']);
		expect(ui.notice).toBe('Saved.');
		fail = true;
		await flow.saveProfile();
		expect(ui.notice).toBe('Not saved: taken');
	});

	it('removing a passkey needs arming; managing passkeys opens the identity provider', async () => {
		const removed: string[] = [];
		const info = { username: 'sam', name: 'Sam', email: '', isAdmin: false, passkeys: [] };
		const { flow, ui, opened } = setup({
			removePasskey: async (id: string) => void removed.push(id),
			accountInfo: async () => info,
			managePasskeysLink: async () => 'http://id/account'
		});
		await flow.removePasskey('p1');
		expect(removed, 'not armed').toEqual([]);
		flow.arm('pk:p1');
		await flow.removePasskey('p1');
		expect(removed).toEqual(['p1']);
		expect(ui.armed).toBeNull();
		await flow.managePasskeys();
		expect(opened).toEqual(['http://id/account']);
	});

	it('a blocked tab leaves a link to the identity provider on the page', async () => {
		const { flow, ui } = setup({ managePasskeysLink: async () => 'http://id/lc/abc' }, true);
		await flow.managePasskeys();
		expect(ui.passkeyLink).toBe('http://id/lc/abc');
		expect(ui.notice).toContain('open your identity provider');
		flow.usedPasskeyLink();
		expect(ui.passkeyLink).toBeNull();
	});
});
