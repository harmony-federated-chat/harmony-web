// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { OWNER_LOCK } from '../logic/push';
import type { TabEnv } from './owner';
import type { BrowserEnv } from './wasm';

// A page restored from the back/forward cache has old state and no lock: start afresh.
if (typeof window !== 'undefined') {
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) location.reload();
	});
}

/** What the callback page posts to the window that opened it (a step-up popup). */
export const CALLBACK_MESSAGE = 'harmony-auth-callback';

/**
 * Opens `url` in a popup and waits until the callback page posts the URL it came back to.
 * Closing the popup cancels. A popup, unlike a redirect, keeps this page and its chat client
 * (whose compared code lives in memory).
 */
function confirmInPopup(url: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const popup = window.open(url, 'harmony-confirm', 'popup,width=480,height=720');
		if (!popup) {
			reject(new Error('Allow pop-ups for this site to confirm, then try again.'));
			return;
		}
		const done = () => {
			window.removeEventListener('message', onMessage);
			clearInterval(timer);
		};
		const onMessage = (e: MessageEvent) => {
			if (e.origin !== location.origin || e.data?.type !== CALLBACK_MESSAGE) return;
			done();
			resolve(String(e.data.url));
		};
		const timer = setInterval(() => {
			if (popup.closed) {
				done();
				reject(new Error('The confirmation was cancelled.'));
			}
		}, 500);
		window.addEventListener('message', onMessage);
	});
}

/** The Web Locks and the channel of the tabs; undefined in a browser without them. */
function tabs(): TabEnv | undefined {
	if (!navigator.locks || typeof BroadcastChannel === 'undefined') return undefined;
	return {
		locks: navigator.locks,
		channel: new BroadcastChannel(OWNER_LOCK) as TabEnv['channel'],
		onLeave: (listener) => window.addEventListener('pagehide', listener)
	};
}

export const browserEnv = (): BrowserEnv => ({
	tabs: tabs(),
	reload: () => location.reload(),
	origin: location.origin,
	storage: sessionStorage,
	navigate: (url) => location.assign(url),
	open: (url) => void window.open(url, '_blank', 'noopener'),
	confirmInPopup,
	fetch: (input, init) => fetch(input, init)
});
