// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { CALLBACK_MESSAGE, confirmInWindow, confirming, handOver, type ConfirmWindow } from './confirm';

const ORIGIN = 'https://app.example';

interface Popup {
	url: string;
	closed: boolean;
	focused: number;
	focus(): void;
	close(): void;
}

function fakeWindow() {
	const popups: Popup[] = [];
	const listeners = new Set<(e: MessageEvent) => void>();
	const state = { blocked: false };
	const win: ConfirmWindow = {
		origin: ORIGIN,
		open: (url) => {
			if (state.blocked) return null;
			const popup: Popup = { url, closed: false, focused: 0, focus: () => void popup.focused++, close: () => void (popup.closed = true) };
			popups.push(popup);
			return popup;
		},
		addEventListener: (_, l) => void listeners.add(l),
		removeEventListener: (_, l) => void listeners.delete(l)
	};
	const answer = (url: string, origin = ORIGIN) =>
		listeners.forEach((l) => l({ origin, data: { type: CALLBACK_MESSAGE, url } } as MessageEvent));
	return { win, popups, listeners, state, answer };
}

describe('confirming in a second window', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('says that it waits while the window is open, and resolves with where it came back to', async () => {
		const f = fakeWindow();
		const done = confirmInWindow('https://idp/a', f.win);
		expect(get(confirming)).not.toBeNull();
		f.answer('https://evil/x', 'https://evil');
		f.answer(`${ORIGIN}/auth/callback?code=1`);
		await expect(done).resolves.toBe(`${ORIGIN}/auth/callback?code=1`);
		expect(get(confirming)).toBeNull();
		expect(f.listeners.size).toBe(0);
	});

	it('takes the answer from a window it did not open, and only its own', async () => {
		vi.useRealTimers();
		const f = fakeWindow();
		const done = confirmInWindow('https://idp/a', f.win, (url) => url.endsWith('state=mine'));
		await expect(handOver(`${ORIGIN}/auth/callback?state=other`, null, ORIGIN)).resolves.toBe(false);
		expect(get(confirming)).not.toBeNull();
		await expect(handOver(`${ORIGIN}/auth/callback?state=mine`, null, ORIGIN)).resolves.toBe(true);
		await expect(done).resolves.toBe(`${ORIGIN}/auth/callback?state=mine`);
		await expect(handOver(`${ORIGIN}/auth/callback?state=mine`, null, ORIGIN), 'nobody waits any more').resolves.toBe(false);
	});

	it('closing the window cancels', async () => {
		const f = fakeWindow();
		const done = expect(confirmInWindow('https://idp/a', f.win)).rejects.toThrow('The confirmation was cancelled.');
		f.popups[0].closed = true;
		await vi.advanceTimersByTimeAsync(500);
		await done;
		expect(get(confirming)).toBeNull();
		expect(f.listeners.size).toBe(0);
	});

	it('"Cancel" closes the window and cancels at once', async () => {
		const f = fakeWindow();
		const done = expect(confirmInWindow('https://idp/a', f.win)).rejects.toThrow('The confirmation was cancelled.');
		get(confirming)!.cancel();
		await done;
		expect(f.popups[0].closed).toBe(true);
		expect(get(confirming)).toBeNull();
		expect(f.listeners.size).toBe(0);
	});

	it('says that pop-ups are blocked', async () => {
		const f = fakeWindow();
		f.state.blocked = true;
		await expect(confirmInWindow('https://idp/a', f.win)).rejects.toThrow('Allow pop-ups for this site to confirm, then try again.');
		expect(get(confirming)).toBeNull();
	});

	it('"Open it again" brings the open window to the front', async () => {
		const f = fakeWindow();
		const done = confirmInWindow('https://idp/a', f.win);
		get(confirming)!.reopen();
		expect(f.popups.length).toBe(1);
		expect(f.popups[0].focused).toBe(1);
		f.answer('back');
		await done;
	});

	it('opens a closed window anew with the same address, and that is not a cancellation', async () => {
		const f = fakeWindow();
		const done = confirmInWindow('https://idp/a', f.win);
		f.popups[0].closed = true;
		get(confirming)!.reopen();
		expect(f.popups.map((p) => p.url)).toEqual(['https://idp/a', 'https://idp/a']);
		await vi.advanceTimersByTimeAsync(2000);
		expect(get(confirming)).not.toBeNull();
		f.answer('back');
		await expect(done).resolves.toBe('back');
	});

	it('says so when the browser blocks the new window', async () => {
		const f = fakeWindow();
		const done = expect(confirmInWindow('https://idp/a', f.win)).rejects.toThrow('Allow pop-ups');
		f.popups[0].closed = true;
		f.state.blocked = true;
		get(confirming)!.reopen();
		await done;
		expect(get(confirming)).toBeNull();
	});

	it('is one confirmation: a second one is refused and leaves the first alone', async () => {
		const f = fakeWindow();
		const first = confirmInWindow('https://idp/a', f.win);
		await expect(confirmInWindow('https://idp/b', f.win)).rejects.toThrow('Another confirmation is open.');
		expect(f.popups.map((p) => p.url)).toEqual(['https://idp/a']);
		expect(get(confirming)).not.toBeNull();
		f.answer('back');
		await expect(first).resolves.toBe('back');
		const next = confirmInWindow('https://idp/c', f.win);
		f.answer('again');
		await expect(next).resolves.toBe('again');
	});
});
