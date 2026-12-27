// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { isServerPage } from './downloads';
import { parseRoute } from './routes';

/** Whether a navigation to `url` is one of the app's pages, which the one shell is. Everything
 * else goes to the server, which makes pages of its own (an account for an invite, the desktop
 * app, a device's code): a page this does not know must not be hidden by the app. */
export function answersWithShell(url: string, appRoot: string): boolean {
	if (isServerPage(url, appRoot)) return false;
	const path = new URL(url).pathname.slice(new URL(appRoot).pathname.length);
	try {
		return parseRoute(path).kind !== 'unknown';
	} catch {
		// Not a valid path.
		return false;
	}
}

/**
 * Whether the service worker may answer a request from its cache: a GET of one of the app's own
 * static files (the build output and `static/`), nothing else. The API, media and everything
 * decrypted never match, so they never reach Cache Storage and never come from it.
 */
export function servedFromCache(req: { url: string; method: string }, origin: string, assets: ReadonlySet<string>): boolean {
	if (req.method !== 'GET') return false;
	const url = new URL(req.url);
	return url.origin === origin && assets.has(url.pathname);
}
