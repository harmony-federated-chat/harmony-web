// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The offline shell: the app's static files (the HTML shell, JS, CSS, both wasm modules, icons)
// are cached when this version installs and served cache-first. Nothing else is ever cached: no
// API responses, no decrypted content, no media, no key material (see `servedFromCache`).
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';
import { self as sw } from '$app/service-worker';
import { servedFromCache } from '../lib/logic/pwa';

const CACHE = `harmony-shell-${version}`;
// Every page path is answered with the same single-page shell, so the one cached `/` stands in for all.
const SHELL = new URL('./', sw.registration.scope).pathname;
// The manifest paths are relative to the base path; the worker's scope is that base.
const ASSETS = new Set<string>([...immutable, ...assets].map((a) => new URL(a.path, sw.registration.scope).pathname));
// In `vite dev` there is no build output: the worker then stays out of the way.
const active = immutable.length > 0;

sw.addEventListener('install', (event) => {
	// No skipWaiting here: a new version waits until the page asks (a 'SKIP_WAITING' message), so
	// the app never swaps its code under an open session.
	if (!active) return;
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([SHELL, ...ASSETS])));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
			await sw.clients.claim();
		})()
	);
});

sw.addEventListener('message', (event) => {
	if (event.data?.type === 'SKIP_WAITING') void sw.skipWaiting();
});

sw.addEventListener('fetch', (event) => {
	if (!active) return;
	const req = event.request;
	if (req.method !== 'GET') return;
	if (req.mode === 'navigate') {
		// The server answers every page path with the shell; offline, the cached shell does.
		event.respondWith(fetch(req).catch(async () => (await caches.match(SHELL, { ignoreVary: true })) ?? Response.error()));
	} else if (servedFromCache(req, sw.location.origin, ASSETS)) {
		// ignoreVary: a module script is a CORS request, the cached copy was not (`Vary: Origin`).
		event.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit ?? fetch(req)));
	}
});

// Room for P2: `push` and `notificationclick` handlers go here.
