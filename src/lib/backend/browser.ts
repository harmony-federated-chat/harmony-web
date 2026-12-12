// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { BrowserEnv } from './wasm';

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

export const browserEnv = (): BrowserEnv => ({
	origin: location.origin,
	storage: sessionStorage,
	navigate: (url) => location.assign(url),
	open: (url) => void window.open(url, '_blank', 'noopener'),
	confirmInPopup,
	fetch: (input, init) => fetch(input, init)
});
