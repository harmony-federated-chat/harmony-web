// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import type { AccountInfo } from '../backend/types';
import { initialPasskeyGate, PasskeyGate } from './passkey-gate';

function setup() {
	let count: number | Error = 0;
	let asked = 0;
	const opened: string[] = [];
	const backend = {
		accountInfo: async () => {
			asked++;
			if (count instanceof Error) throw count;
			return { passkeys: Array.from({ length: count }, (_, i) => ({ id: `pk${i}`, name: 'k', created: '' })) } as unknown as AccountInfo;
		},
		managePasskeysLink: () => 'https://id.example/account'
	} as unknown as Backend;
	const gate = new PasskeyGate(backend, initialPasskeyGate(), (url) => void opened.push(url));
	return { gate, ui: gate.ui, opened, asked: () => asked, set: (n: number | Error) => (count = n) };
}

describe('nobody without a passkey', () => {
	it('an empty list asks for one, once', async () => {
		const t = setup();
		await t.gate.check();
		await t.gate.check();
		expect(t.ui.missing).toBe(true);
		expect(t.asked()).toBe(1);
	});

	it('shows nothing with a passkey, or when the lookup fails', async () => {
		for (const n of [1, new Error('no accounts on this server')]) {
			const t = setup();
			t.set(n);
			await t.gate.check();
			expect(t.ui.missing).toBe(false);
		}
	});

	it('does not look again before the button is pressed', async () => {
		const t = setup();
		await t.gate.check();
		await t.gate.recheck();
		expect(t.asked()).toBe(1);
	});

	it('opens the passkeys page and closes once there is one; a failure in between keeps it', async () => {
		const t = setup();
		await t.gate.check();
		t.gate.add();
		expect(t.opened).toEqual(['https://id.example/account']);
		expect(t.ui.waiting).toBe(true);
		await t.gate.recheck();
		t.set(new Error('offline'));
		await t.gate.recheck();
		expect(t.ui.missing).toBe(true);
		t.set(1);
		await t.gate.recheck();
		expect(t.ui).toEqual({ missing: false, waiting: false });
		await t.gate.recheck();
		expect(t.asked()).toBe(4);
	});
});
