// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's move tests (`account.rs`), for the web.
import { describe, expect, it, vi } from 'vitest';
import type { Backend } from '../backend/backend';
import { MoveFlow, OTHER_DEVICES, initialMove, isAddress, moveError } from './move';

function setup(calls: Record<string, (...a: never[]) => Promise<unknown>> = {}) {
	const saved: string[] = [];
	const flow = new MoveFlow(calls as unknown as Backend, initialMove(), { save: (n) => void saved.push(n) });
	return { flow, ui: flow.ui, saved };
}
const archive = { name: 'x.zip', blob: new Blob([]) };
const started = (active: boolean) => async () => ({ active, archive });

describe('moving the account', () => {
	it('goes from the address to the confirmation to what is left', async () => {
		const asked: string[] = [];
		const { flow, ui, saved } = setup({ startAccountMove: async (a: never) => (asked.push(a), { active: false, archive }) });
		flow.open(false);
		expect([ui.step, flow.ready]).toEqual([1, false]);
		flow.input('alice');
		await flow.next();
		expect(ui.step).toBe(1);
		expect(ui.error).not.toBeNull();
		flow.input(' alice@new.example ');
		expect(ui.error).toBeNull();
		await flow.next();
		expect([ui.step, ui.input]).toEqual([2, 'alice@new.example']);
		expect(asked).toEqual([]);
		await flow.next();
		expect(asked).toEqual(['alice@new.example']);
		expect(saved).toEqual(['x.zip']);
		expect([ui.step, ui.active, ui.open]).toEqual([3, false, true]);
		await flow.next();
		expect(ui.open).toBe(false);
	});

	it('back keeps the address', async () => {
		const { flow, ui } = setup();
		flow.open(false);
		flow.input('alice@new.example');
		await flow.next();
		flow.back();
		expect([ui.step, ui.input]).toEqual([1, 'alice@new.example']);
	});

	it('says when the new account had confirmed already', async () => {
		const { flow, ui } = setup({ startAccountMove: started(true) });
		flow.open(false);
		flow.input('alice@new.example');
		await flow.next();
		await flow.next();
		expect([ui.step, ui.active]).toEqual([3, true]);
	});

	it('an error stays in its step and can be tried again', async () => {
		let fail = true;
		const { flow, ui } = setup({ startAccountMove: async () => (fail ? Promise.reject(new Error('no')) : { active: false, archive }) });
		flow.open(false);
		flow.input('alice@new.example');
		await flow.next();
		await flow.next();
		expect([ui.step, ui.busy, ui.error]).toEqual([2, false, 'no']);
		fail = false;
		await flow.next();
		expect([ui.step, ui.error]).toEqual([3, null]);
	});

	it('closing while the browser waits leaves nothing busy', async () => {
		let answer: (v: unknown) => void = () => {};
		const { flow, ui, saved } = setup({ startAccountMove: () => new Promise((r) => (answer = r)) });
		flow.open(false);
		flow.input('alice@new.example');
		await flow.next();
		const waiting = flow.next();
		expect(ui.busy).toBe(true);
		flow.back();
		expect(ui.step).toBe(2);
		flow.close();
		flow.open(false);
		expect([ui.busy, ui.step]).toEqual([false, 1]);
		answer({ active: false, archive });
		await waiting;
		// The file is saved; the dialog that was opened again is left alone.
		expect(saved).toEqual(['x.zip']);
		expect([ui.step, ui.input]).toEqual([1, '']);
	});

	it('a move that went through after closing says what is left', async () => {
		let answer: (v: unknown) => void = () => {};
		const { flow, ui } = setup({ startAccountMove: () => new Promise((r) => (answer = r)) });
		flow.open(false);
		flow.input('alice@new.example');
		await flow.next();
		const waiting = flow.next();
		flow.close();
		answer({ active: false, archive });
		await waiting;
		expect([ui.open, ui.step, ui.busy, ui.input]).toEqual([true, 3, false, 'alice@new.example']);
	});

	it('finishing a move is one question and its answer', async () => {
		let asked = '';
		const { flow, ui } = setup({ finishAccountMove: async (a: never) => ((asked = a), { active: false }) });
		flow.open(true);
		await flow.next();
		expect(asked).toBe('');
		flow.input('alice@old.example');
		expect(flow.ready).toBe(true);
		await flow.next();
		expect(asked).toBe('alice@old.example');
		expect([ui.step, ui.active]).toEqual([2, false]);
		await flow.next();
		expect(ui.open).toBe(false);
	});

	it('says in plain words why a move was refused', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(moveError(new Error('the server answered 403: the key trial for certificate 9 is missing or does not verify'))).toBe(OTHER_DEVICES);
		expect(moveError(new Error('Forbidden (403): the key trial for certificate 12 is missing or does not verify'))).toBe(OTHER_DEVICES);
		expect(moveError(new Error('the server answered 409: the source confirmed another target'))).toBe('The source confirmed another target.');
		expect(moveError(new Error('The sign-in was cancelled.'))).toBe('The sign-in was cancelled.');
		vi.restoreAllMocks();
	});

	it('addresses', () => {
		expect(isAddress('a@b.c')).toBe(true);
		expect(isAddress('a@b.c:8443')).toBe(true);
		expect(isAddress('alice')).toBe(false);
		expect(isAddress('a b@c')).toBe(false);
	});
});
