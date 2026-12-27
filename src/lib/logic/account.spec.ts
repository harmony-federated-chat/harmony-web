// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `account.rs` tests (own account part), for the web.
import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import { AccountFlow, initialAccount } from './account';

type Calls = Partial<Record<keyof Backend, (...args: never[]) => unknown>>;

function setup(calls: Calls = {}) {
	const toasts: string[] = [];
	const saved: string[] = [];
	const opened: string[] = [];
	let signedOut = 0;
	const flow = new AccountFlow(calls as unknown as Backend, initialAccount(), {
		toast: (t) => void toasts.push(t),
		save: (name) => void saved.push(name),
		open: (url) => void opened.push(url),
		signOut: async () => void signedOut++
	});
	return { flow, ui: flow.ui, toasts, saved, opened, signedOut: () => signedOut };
}

describe('own account', () => {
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
			managePasskeysLink: () => 'http://id/account'
		});
		await flow.removePasskey('p1');
		expect(removed, 'not armed').toEqual([]);
		flow.arm('pk:p1');
		await flow.removePasskey('p1');
		expect(removed).toEqual(['p1']);
		expect(ui.armed).toBeNull();
		// Within the click, or the browser blocks the tab.
		flow.managePasskeys();
		expect(opened).toEqual(['http://id/account']);
	});
});
