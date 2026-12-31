// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropKept, isCrash, mayRescue, RELOADS_MS, showsMore, stash, takeKept, takeTrace, watchAnswer, writesElsewhere, type Kept } from './rescue';

const store = () => {
	const m = new Map<string, string>();
	return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

const kept: Kept = { account: 'a@x', drafts: { c1: 'half a sent' }, sent: [{ conversationId: 'c1', nonce: 'n', content: 'hi', createdAt: 3 }] };

describe('what is kept over the reload', () => {
	it('is given back once', () => {
		const s = store();
		expect(takeKept(() => s, 'a@x')).toBeNull();
		const client = { keysInUse: true, sends: [{ ms: 12_000, at: 'keys', here: 10_000 }] };
		stash(s, 5, kept, { why: 'send', client });
		expect(takeKept(() => s, 'a@x')).toEqual(kept);
		expect(takeKept(() => s, 'a@x')).toBeNull();
		expect(JSON.parse(takeTrace(() => s)!)).toEqual({ why: 'send', at: '1970-01-01T00:00:00.005Z', client });
		expect(takeTrace(() => s)).toBeNull();
	});

	it('is for the same account only, and gone after a sign-out', () => {
		const s = store();
		stash(s, 5, kept, { why: 'crash' });
		expect(takeKept(() => s, 'b@x')).toBeNull();
		expect(takeKept(() => s, 'a@x')).toBeNull();
		stash(s, 5, kept, { why: 'crash' });
		dropKept(() => s);
		expect(takeKept(() => s, 'a@x')).toBeNull();
	});

	it('happens three times in ten minutes at most', () => {
		const s = store();
		for (const at of [1000, 2000, 3000]) {
			expect(mayRescue(() => s, at)).toBe(true);
			stash(s, at, kept, { why: 'crash' });
		}
		expect(mayRescue(() => s, 4000)).toBe(false);
		expect(mayRescue(() => s, 1000 + RELOADS_MS)).toBe(true);
	});

	it('does not happen without storage, and nothing throws', () => {
		const none = () => {
			throw new Error('denied');
		};
		expect(mayRescue(none, 1)).toBe(false);
		expect(takeKept(none, 'a')).toBeNull();
		expect(takeTrace(none)).toBeNull();
		expect(() => dropKept(none)).not.toThrow();
	});
});

it('sees dialogs and the settings', () => {
	const root = (found: unknown) => ({ querySelector: () => found }) as never;
	expect(showsMore(root(null), '/channels/a/b')).toBe(false);
	expect(showsMore(root({}), '/channels/a/b')).toBe(true);
	expect(showsMore(root(null), '/settings')).toBe(true);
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

	it('goes on after a failure of what it calls', async () => {
		const stuck = vi.fn(async () => {
			if (stuck.mock.calls.length === 1) throw new Error('no');
			return true;
		});
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		watchAnswer(new Promise(() => {}), () => true, stuck);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(stuck).toHaveBeenCalledTimes(2);
		warn.mockRestore();
	});

	it('ends with the answer, also a failure', async () => {
		const stuck = vi.fn(() => true);
		watchAnswer(Promise.reject(new Error('no')), () => true, stuck);
		watchAnswer(new Promise((r) => setTimeout(r, 5000)), () => true, stuck);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(stuck).not.toHaveBeenCalled();
	});
});
