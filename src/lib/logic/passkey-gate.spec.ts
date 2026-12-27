// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import { initialPasskeyGate, PasskeyGate } from './passkey-gate';

function setup() {
	let needs: boolean | Error = true;
	let asked = 0;
	const opened: string[] = [];
	let link: string | Error = 'https://id.example/lc/once';
	const backend = {
		passkeyLink: async () => {
			if (link instanceof Error) throw link;
			return link;
		},
		needsPasskey: async () => {
			asked++;
			if (needs instanceof Error) throw needs;
			return needs;
		},
		managePasskeysLink: () => 'https://id.example/account'
	} as unknown as Backend;
	let blocked = false;
	let tabs = 0;
	const gate = new PasskeyGate(backend, initialPasskeyGate(), () => {
		if (blocked) return null;
		tabs++;
		return (url) => void opened.push(url);
	});
	return { gate, ui: gate.ui, opened, asked: () => asked, set: (n: boolean | Error) => (needs = n), block: () => (blocked = true), tabs: () => tabs, refuse: () => (link = new Error('refused')), answer: (url: string) => (link = url) };
}

describe('nobody without a passkey', () => {
	it('a server that needs one asks for it, once', async () => {
		const t = setup();
		await t.gate.check();
		await t.gate.check();
		expect(t.ui.missing).toBe(true);
		expect(t.asked()).toBe(1);
	});

	it('shows nothing when none is needed, or when the lookup fails', async () => {
		for (const n of [false, new Error('no accounts on this server')]) {
			const t = setup();
			t.set(n);
			await t.gate.check();
			expect(t.ui.missing).toBe(false);
		}
	});

	it('closes once there is one, also when it was added elsewhere', async () => {
		const t = setup();
		await t.gate.check();
		t.set(false);
		await t.gate.recheck();
		expect(t.ui.missing).toBe(false);
		await t.gate.recheck();
		expect(t.asked()).toBe(2);
	});

	it('looks again after a failed first lookup, until the server has answered', async () => {
		const t = setup();
		t.set(new Error('offline'));
		await t.gate.check();
		// The backup reminder need not wait any longer.
		expect(t.ui).toMatchObject({ looked: true, told: false, missing: false });
		t.set(true);
		await t.gate.recheck();
		expect(t.ui).toMatchObject({ told: true, missing: true });
	});

	it('opens a tab within the press and sends it to the one-time link', async () => {
		const t = setup();
		await t.gate.check();
		const added = t.gate.add();
		// Before anything is waited for, or the browser blocks it.
		expect(t.tabs()).toBe(1);
		await added;
		expect(t.opened).toEqual(['https://id.example/lc/once']);
		expect(JSON.stringify(t.ui)).not.toContain('/lc/');
	});

	it('opens the passkeys page when there is no link, and closes once there is a passkey', async () => {
		const t = setup();
		await t.gate.check();
		t.refuse();
		await t.gate.add();
		expect(t.opened).toEqual(['https://id.example/account']);
		expect(t.ui).toMatchObject({ waiting: true, blocked: false });
		t.set(new Error('offline'));
		await t.gate.recheck();
		expect(t.ui.missing).toBe(true);
		t.set(false);
		await t.gate.recheck();
		expect(t.ui).toMatchObject({ missing: false, waiting: false });
	});

	it('follows only a web address from the server', async () => {
		const t = setup();
		await t.gate.check();
		// In the tab opened from here, this would run as the app.
		t.answer('javascript:alert(1)');
		await t.gate.add();
		expect(t.opened).toEqual(['https://id.example/account']);
	});

	it('says when the browser did not open the page', async () => {
		const t = setup();
		await t.gate.check();
		t.block();
		await t.gate.add();
		expect(t.ui).toMatchObject({ waiting: false, blocked: true });
	});
});
