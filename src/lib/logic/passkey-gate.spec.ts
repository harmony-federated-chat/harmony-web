// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import { initialPasskeyGate, PasskeyGate } from './passkey-gate';

function setup() {
	let needs: boolean | Error = true;
	let asked = 0;
	const opened: string[] = [];
	const backend = {
		needsPasskey: async () => {
			asked++;
			if (needs instanceof Error) throw needs;
			return needs;
		},
		managePasskeysLink: () => 'https://id.example/account'
	} as unknown as Backend;
	let blocked = false;
	const gate = new PasskeyGate(backend, initialPasskeyGate(), (url) => {
		if (!blocked) opened.push(url);
		return !blocked;
	});
	return { gate, ui: gate.ui, opened, asked: () => asked, set: (n: boolean | Error) => (needs = n), block: () => (blocked = true) };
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

	it('opens the passkeys page and closes once there is one; a failure in between keeps it', async () => {
		const t = setup();
		await t.gate.check();
		t.gate.add();
		expect(t.opened).toEqual(['https://id.example/account']);
		expect(t.ui).toMatchObject({ waiting: true, blocked: false });
		t.set(new Error('offline'));
		await t.gate.recheck();
		expect(t.ui.missing).toBe(true);
		t.set(false);
		await t.gate.recheck();
		expect(t.ui).toMatchObject({ missing: false, waiting: false });
	});

	it('says when the browser did not open the page', async () => {
		const t = setup();
		await t.gate.check();
		t.block();
		t.gate.add();
		expect(t.ui).toMatchObject({ waiting: false, blocked: true });
	});
});
