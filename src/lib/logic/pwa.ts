// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { isServerPage } from './downloads';

/** Whether a navigation to `url` is one of the app's pages, which the one shell is. The rest the
 * server makes: the download page (`isServerPage`), the protocol's routes and the health checks. */
export function answersWithShell(url: string, appRoot: string): boolean {
	const path = new URL(url).pathname.slice(new URL(appRoot).pathname.length);
	return !isServerPage(url, appRoot) && !/^(\.p2|\.well-known|healthz|readyz)(\/|$)/.test(path);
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
