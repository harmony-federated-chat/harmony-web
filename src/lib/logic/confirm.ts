// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Confirming a sensitive action in a second window (core §6.6). A popup, unlike a redirect,
 * keeps this page and its chat client (whose compared code lives in memory). While one is open,
 * `confirming` says so and can bring it back; the widget is `ConfirmDialog.svelte`.
 */

import { writable } from 'svelte/store';

/** What the callback page posts to the window that opened it. */
export const CALLBACK_MESSAGE = 'harmony-auth-callback';

/** The windows of the app talk here: a phone may bring the callback back to a window that this
 * one did not open. */
const CHANNEL = 'harmony-confirm';
const TAKEN = 'harmony-auth-taken';
/** How long the callback page waits for the page that asked. */
const ANSWER_MS = 1500;

const BLOCKED = 'Allow pop-ups for this site to confirm, then try again.';

export const confirming = writable<{ reopen(): void; cancel(): void } | null>(null);
let open = false;

export interface ConfirmWindow {
	origin: string;
	open(url: string, name: string, features: string): { closed: boolean; focus(): void; close(): void } | null;
	addEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
	removeEventListener(type: 'message', listener: (e: MessageEvent) => void): void;
}

/**
 * Opens `url` in a popup and waits until the callback page posts the URL it came back to.
 * Closing the popup cancels. There is never more than one: the answer of one must not be
 * taken for the other's, nor one that is not `mine`.
 */
export function confirmInWindow(url: string, win: ConfirmWindow, mine: (url: string) => boolean = () => true): Promise<string> {
	return new Promise((resolve, reject) => {
		if (open) {
			reject(new Error('Another confirmation is open. Finish it first.'));
			return;
		}
		const show = () => win.open(url, 'harmony-confirm', 'popup,width=480,height=720');
		let popup = show();
		if (!popup) {
			reject(new Error(BLOCKED));
			return;
		}
		open = true;
		const channel = new BroadcastChannel(CHANNEL);
		const done = () => {
			open = false;
			confirming.set(null);
			win.removeEventListener('message', onMessage);
			channel.close();
			clearInterval(timer);
		};
		const cancel = () => {
			done();
			popup?.close();
			reject(new Error('The confirmation was cancelled.'));
		};
		const onMessage = (e: MessageEvent) => {
			if (e.origin === win.origin) take(e);
		};
		// A channel only reaches this origin's own windows.
		const take = (e: MessageEvent) => {
			if (e.data?.type !== CALLBACK_MESSAGE || !mine(String(e.data.url))) return;
			channel.postMessage({ type: TAKEN, url: e.data.url });
			done();
			resolve(String(e.data.url));
		};
		channel.onmessage = take;
		const timer = setInterval(() => {
			if (popup?.closed) cancel();
		}, 500);
		win.addEventListener('message', onMessage);
		confirming.set({
			cancel,
			// Called from a click, so the browser lets a new window open.
			reopen: () => {
				if (popup && !popup.closed) {
					popup.focus();
					return;
				}
				popup = show();
				if (!popup) {
					done();
					reject(new Error(BLOCKED));
				}
			}
		});
	});
}

/**
 * The callback page's side: gives `url` to the page that waits for it, whether or not that page
 * opened this window. Resolves with whether one took it.
 */
export function handOver(url: string, opener: Pick<Window, 'postMessage'> | null, origin: string): Promise<boolean> {
	return new Promise((resolve) => {
		const channel = new BroadcastChannel(CHANNEL);
		const done = (taken: boolean) => {
			clearTimeout(timer);
			channel.close();
			resolve(taken);
		};
		const timer = setTimeout(() => done(false), ANSWER_MS);
		channel.onmessage = (e) => {
			if (e.data?.type === TAKEN && e.data.url === url) done(true);
		};
		const message = { type: CALLBACK_MESSAGE, url };
		opener?.postMessage(message, origin);
		channel.postMessage(message);
	});
}
