// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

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
