// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's move tests (`account.rs`), for the web.
import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import { MoveFlow, initialMove, isAddress } from './move';

function setup(calls: Record<string, (...a: never[]) => Promise<unknown>> = {}) {
	const done: string[] = [];
	const saved: string[] = [];
	const flow = new MoveFlow(calls as unknown as Backend, initialMove(), { done: (t) => void done.push(t), save: (n) => void saved.push(n) });
	return { flow, ui: flow.ui, done, saved };
}
const started = async () => ({ message: 'saved as x', archive: { name: 'x.zip', blob: new Blob([]) } });

describe('moving the account', () => {
	it('needs an address and the confirmation', async () => {
		let asked: string[] = [];
		const { flow, ui, done, saved } = setup({ startAccountMove: async (a: never) => (asked.push(a), started()) });
		flow.open(false);
		await flow.submit();
		expect(ui.busy).toBe(false);
		flow.input('alice');
		ui.confirmed = true;
		await flow.submit();
		expect(ui.error).not.toBeNull();
		expect(asked).toEqual([]);
		flow.input('alice@new.example');
		expect(ui.error).toBeNull();
		ui.confirmed = false;
		expect(flow.ready).toBe(false);
		await flow.submit();
		expect(asked).toEqual([]);
		ui.confirmed = true;
		expect(flow.ready).toBe(true);
		await flow.submit();
		expect(asked).toEqual(['alice@new.example']);
		expect(saved).toEqual(['x.zip']);
		expect(ui.open).toBe(false);
		expect(done).toEqual(['saved as x']);
	});

	it('a failure keeps the dialog open and says why', async () => {
		const { flow, ui, done } = setup({ startAccountMove: async () => Promise.reject(new Error('no')) });
		flow.open(false);
		flow.input('alice@new.example');
		ui.confirmed = true;
		await flow.submit();
		expect(ui.open).toBe(true);
		expect(ui.busy).toBe(false);
		expect(ui.error).toBe('no');
		expect(done).toEqual([]);
	});

	it('finishing a move needs no tick but an address', async () => {
		let asked = '';
		const { flow, ui, done } = setup({ finishAccountMove: async (a: never) => ((asked = a), 'Done') });
		flow.open(true);
		await flow.submit();
		expect(asked).toBe('');
		flow.input('alice@old.example');
		expect(flow.ready).toBe(true);
		await flow.submit();
		expect(asked).toBe('alice@old.example');
		expect(done).toEqual(['Done']);
		expect(ui.open).toBe(false);
	});

	it('addresses', () => {
		expect(isAddress('a@b.c')).toBe(true);
		expect(isAddress('a@b.c:8443')).toBe(true);
		expect(isAddress('alice')).toBe(false);
		expect(isAddress('a b@c')).toBe(false);
	});
});
