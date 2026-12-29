// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import type { Backend } from '../backend/backend';
import { initialPasskeyGate, PasskeyGate } from './passkey-gate';

function setup() {
	let needs: boolean | Error = true;
	let asked = 0;
	const opened: string[] = [];
	let link: string | Error | Promise<string> = 'https://id.example/lc/once';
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
	let closed = 0;
	let gone = false;
	const gate = new PasskeyGate(backend, initialPasskeyGate(), () => {
		if (blocked) return null;
		tabs++;
		return {
			go: (url) => {
				if (!gone) opened.push(url);
				return !gone;
			},
			close: () => void closed++
		};
	});
	return { gate, ui: gate.ui, opened, asked: () => asked, set: (n: boolean | Error) => (needs = n), block: () => (blocked = true), tabs: () => tabs, refuse: () => (link = new Error('refused')), answer: (url: string | Promise<string>) => (link = url), fail: (name: string) => (link = Object.assign(new Error('x'), { name })), closed: () => closed, leave: () => (gone = true) };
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

	it('says when to try again after too many links, and opens no page', async () => {
		const t = setup();
		await t.gate.check();
		t.fail('PasskeyLinkLimited');
		await t.gate.add();
		expect(t.opened).toEqual([]);
		expect(t.closed()).toBe(1);
		expect(t.ui).toMatchObject({ waiting: false, refused: 'Wait a minute and try again.' });
		t.answer('https://id.example/lc/once');
		await t.gate.add();
		expect(t.ui).toMatchObject({ waiting: true, refused: '' });
	});

	it('opens the passkeys page for an administrator, who gets no link, and says what to do if it asks to sign in', async () => {
		const t = setup();
		await t.gate.check();
		t.fail('PasskeyLinkForAdmin');
		await t.gate.add();
		expect(t.opened).toEqual(['https://id.example/account']);
		expect(t.closed()).toBe(0);
		expect(t.ui.waiting).toBe(true);
		expect(t.ui.refused).toMatch(/^If the page asks you to sign in, /);
		t.set(false);
		await t.gate.recheck();
		expect(t.ui).toMatchObject({ missing: false, waiting: false, refused: '' });
	});

	it('stops waiting when the tab was closed or taken elsewhere before the answer', async () => {
		const t = setup();
		await t.gate.check();
		t.leave();
		await t.gate.add();
		expect(t.ui).toMatchObject({ waiting: false, blocked: false });
	});

	it('opens the passkeys page when the link takes too long', async () => {
		vi.useFakeTimers();
		try {
			const t = setup();
			await t.gate.check();
			t.answer(new Promise(() => {}));
			const added = t.gate.add();
			await vi.advanceTimersByTimeAsync(9_000);
			expect(t.opened).toEqual([]);
			await vi.advanceTimersByTimeAsync(1_000);
			await added;
			expect(t.opened).toEqual(['https://id.example/account']);
		} finally {
			vi.useRealTimers();
		}
	});

	it('says when the browser did not open the page', async () => {
		const t = setup();
		await t.gate.check();
		t.block();
		await t.gate.add();
		expect(t.ui).toMatchObject({ waiting: false, blocked: true });
	});
});
