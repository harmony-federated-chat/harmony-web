// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { confirmInWindow } from '../logic/confirm';
import { OWNER_LOCK } from '../logic/push';
import { isCrash } from '../logic/rescue';
import type { TabEnv } from './owner';
import type { BrowserEnv } from './wasm';

// A page restored from the back/forward cache has old state and no lock: start afresh.
if (typeof window !== 'undefined') {
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) location.reload();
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

/** A page that was hidden for less than this has missed nothing. */
const AWAY_MS = 30_000;

function onBack(listener: () => void): void {
	let since = document.visibilityState === 'hidden' ? Date.now() : undefined;
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') since ??= Date.now();
		else {
			if (since !== undefined && Date.now() - since >= AWAY_MS) listener();
			since = undefined;
		}
	});
}

function onCrash(listener: () => void): void {
	window.addEventListener('error', (e) => isCrash(e.error) && listener());
	window.addEventListener('unhandledrejection', (e) => isCrash(e.reason) && listener());
}

export const browserEnv = (): BrowserEnv => ({
	tabs: tabs(),
	reload: () => location.reload(),
	onBack,
	onCrash,
	awake: () => document.visibilityState === 'visible' && navigator.onLine,
	origin: location.origin,
	storage: sessionStorage,
	kept: localStorage,
	navigate: (url) => location.assign(url),
	open: (url) => void window.open(url, '_blank', 'noopener'),
	confirmInPopup: (url, mine) => confirmInWindow(url, window, mine),
	fetch: (input, init) => fetch(input, init)
});
