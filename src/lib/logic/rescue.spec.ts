// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGAIN_MS, isCrash, joinTexts, mayRescue, stash, takeTexts, takeTrace, watchAnswer, writesElsewhere } from './rescue';

const store = () => {
	const m = new Map<string, string>();
	return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('what is kept over the reload', () => {
	it('gives the texts and the trace back once', () => {
		const s = store();
		expect(takeTexts(s)).toEqual({});
		stash(s, 5, { c1: 'half a sent' }, { why: 'send', client: { keysInUse: true, sends: [{ ms: 10_000, at: 'keys' }] } });
		expect(takeTexts(s)).toEqual({ c1: 'half a sent' });
		expect(takeTexts(s)).toEqual({});
		expect(JSON.parse(takeTrace(s)!)).toEqual({ why: 'send', at: '1970-01-01T00:00:00.005Z', client: { keysInUse: true, sends: [{ ms: 10_000, at: 'keys' }] } });
		expect(takeTrace(s)).toBeNull();
	});

	it('is not done again right away', () => {
		const s = store();
		expect(mayRescue(s, 1000)).toBe(true);
		stash(s, 1000, {}, { why: 'crash' });
		expect(mayRescue(s, 1000 + AGAIN_MS - 1)).toBe(false);
		expect(mayRescue(s, 1000 + AGAIN_MS)).toBe(true);
	});

	it('has what was sent before what is being written', () => {
		expect(joinTexts([{ id: 'a', text: 'one' }, { id: 'a', text: 'two' }, { id: 'b', text: ' ' }], { a: 'three', c: 'four' })).toEqual({ a: 'one\ntwo\nthree', c: 'four' });
	});
});

it('sees what is written in other fields', () => {
	const field = (value: string, attr: string[] = [], type = 'text') => ({ value, defaultValue: '', type, hasAttribute: (a: string) => attr.includes(a) });
	const root = (...fields: unknown[]) => ({ querySelectorAll: () => fields }) as never;
	expect(writesElsewhere(root(field(''), field('hi', ['data-message-field']), field('on', [], 'checkbox')))).toBe(false);
	expect(writesElsewhere(root(field('a name')))).toBe(true);
});

it('tells a crash of the client from other errors', () => {
	expect(isCrash(new Error('unreachable'))).toBe(false);
	expect(isCrash(new WebAssembly.RuntimeError('unreachable'))).toBe(true);
	const other = new WebAssembly.RuntimeError('unreachable');
	other.stack = 'at https://a.test/harmony_highlight_wasm_bg.wasm:1';
	expect(isCrash(other)).toBe(false);
});

describe('the wait for an answer', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('counts only the time in which the page is awake, and asks until something was done', async () => {
		let awake = false;
		const stuck = vi.fn(() => stuck.mock.calls.length > 1);
		watchAnswer(new Promise(() => {}), () => awake, stuck);
		await vi.advanceTimersByTimeAsync(60_000);
		awake = true;
		await vi.advanceTimersByTimeAsync(9_000);
		expect(stuck).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(stuck).toHaveBeenCalledTimes(2);
	});

	it('ends with the answer, also a failure', async () => {
		const stuck = vi.fn(() => true);
		watchAnswer(Promise.reject(new Error('no')), () => true, stuck);
		watchAnswer(new Promise((r) => setTimeout(r, 5000)), () => true, stuck);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(stuck).not.toHaveBeenCalled();
	});
});
