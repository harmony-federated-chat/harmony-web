// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's move tests (`account.rs`), for the web.
import { describe, expect, it, vi } from 'vitest';
import type { Backend } from '../backend/backend';
import { safeNext } from './invite';
import { MoveFlow, OTHER_DEVICES, finishMoveParams, initialMove, isAddress, moveError, wrongAccount } from './move';

const LINK = 'https://chat.new.example/settings?finish-move=alice%40old.example&as=alice%40new.example';

function setup(calls: Record<string, (...a: never[]) => Promise<unknown>> = {}, me = 'alice@new.example') {
	const saved: string[] = [];
	const all = { finishMoveLink: async () => null, ...calls };
	const flow = new MoveFlow(all as unknown as Backend, initialMove(), { save: (n) => void saved.push(n), me: () => me });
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

	async function started2(calls: Record<string, (...a: never[]) => Promise<unknown>>) {
		const s = setup({ startAccountMove: started(false), ...calls });
		s.flow.open(false);
		s.flow.input('alice@new.example');
		await s.flow.next();
		await s.flow.next();
		return s;
	}

	it('has the link to the new server when what is left is shown', async () => {
		let asked = '';
		const { ui } = await started2({ finishMoveLink: async (a: never) => ((asked = a), LINK) });
		expect([asked, ui.step, ui.link]).toEqual(['alice@new.example', 3, LINK]);
	});

	it('a failed lookup does not make the move look failed', async () => {
		const { ui } = await started2({ finishMoveLink: async () => Promise.reject(new Error('offline')) });
		expect([ui.step, ui.link, ui.error, ui.busy]).toEqual([3, null, null, false]);
	});

	it('needs no link when the move is done', async () => {
		const { ui } = await started2({ startAccountMove: started(true), finishMoveLink: async () => LINK });
		expect([ui.step, ui.link]).toEqual([3, null]);
	});

	it('a link opens finishing with the old address, and confirms nothing by itself', async () => {
		let asked = 0;
		const { flow, ui } = setup({ finishAccountMove: async () => (asked++, { active: true }) });
		flow.openFinish('alice@old.example', 'alice@new.example');
		expect([ui.open, ui.finish, ui.step, ui.input, ui.linked, flow.ready, asked]).toEqual([true, true, 1, 'alice@old.example', true, true, 0]);
		await flow.next();
		expect(asked).toBe(1);
	});

	it('a link for another account cannot be confirmed', async () => {
		let asked = 0;
		const { flow, ui } = setup({ finishAccountMove: async () => (asked++, { active: true }) }, 'bob@new.example');
		flow.openFinish('alice@old.example', 'alice@new.example');
		expect(wrongAccount(ui, 'bob@new.example')).toBe(true);
		expect(flow.ready).toBe(false);
		await flow.next();
		expect([asked, ui.step]).toEqual([0, 1]);
		// Opened by hand, it is a plain question again.
		flow.open(true);
		expect(wrongAccount(ui, 'bob@new.example')).toBe(false);
	});

	it('reads only addresses from a link', () => {
		const read = (q: string) => finishMoveParams(new URLSearchParams(q));
		expect(read('finish-move=alice%40old.example&as=alice%40new.example')).toEqual({ old: 'alice@old.example', as: 'alice@new.example' });
		expect(read('finish-move=alice%40old.example')).toEqual({ old: 'alice@old.example', as: '' });
		expect(read('finish-move=alice%40old.example&as=nobody')).toEqual({ old: 'alice@old.example', as: '' });
		for (const q of ['', 'finish-move=', 'finish-move=alice', 'finish-move=a+b%40c', 'as=alice%40new.example']) expect(read(q), q).toBeNull();
	});

	it('the link is kept through the sign-in', () => {
		const url = new URL(LINK);
		const login = new URL(`https://chat.new.example/login?next=${encodeURIComponent(url.pathname + url.search)}`);
		const back = new URL(safeNext(login.searchParams.get('next')), login);
		expect(back.pathname).toBe('/settings');
		expect(finishMoveParams(back.searchParams)).toEqual({ old: 'alice@old.example', as: 'alice@new.example' });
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
