// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The offline shell: the app's static files (the HTML shell, JS, CSS, both wasm modules, icons)
// are cached when this version installs and served cache-first, pages with the shell of the same
// version: a start does not wait for the network, and a new version is offered once it is cached. Nothing else is ever cached: no
// API responses, no decrypted content, no media, no key material (see `servedFromCache`).
import { assets, immutable } from '$app/manifest';
import { version } from '$app/env';
import { self as sw } from '$app/service-worker';
import { clickAction, notificationFor, OWNER_LOCK } from '../lib/logic/push';
import { hostOfScope, perTag, withContent, type OnScreen, type Reader } from '../lib/logic/push-content';
import { readPushChoice } from '../lib/logic/push-setting';
import { answersWithShell, servedFromCache } from '../lib/logic/pwa';

// Reads the message of a push (crate harmony-push-wasm). Globs, so that a build without the package
// works: pushes then show no content. A worker cannot `import()`, so the glue is part of this script.
interface PushModule {
	default(input: { module_or_path: Response | Promise<Response> }): Promise<unknown>;
	PushReader: { open(database: string, name: string): Promise<Reader | undefined> };
}
const [push] = Object.values(import.meta.glob<PushModule>('../lib/wasm-push/harmony_push_wasm.js', { eager: true }));
const [pushWasm] = Object.values(import.meta.glob<string>('../lib/wasm-push/harmony_push_wasm_bg.wasm', { eager: true, query: '?url', import: 'default' }));

// The app's own root: where this script lives, whatever the scope it is registered under.
const appRoot = new URL('./', sw.location.href).href;
const CACHE = `harmony-shell-${version}`;
// Every page path is answered with the same single-page shell, so the one cached `/` stands in for all.
const SHELL = new URL('./', appRoot).pathname;
// The manifest paths are relative to the base path; the worker's scope is that base.
const ASSETS = new Set<string>([...immutable, ...assets].map((a) => new URL(a.path, appRoot).pathname));
if (pushWasm) ASSETS.add(new URL(pushWasm, appRoot).pathname);
// In `vite dev` there is no build output: the worker then stays out of the way.
const active = immutable.length > 0;
// Besides the root registration (the offline app), the same script is registered under
// `push/<server>/` only to hold that server's push subscription: no caching, no fetch handling.
const root = sw.registration.scope === appRoot;

sw.addEventListener('install', (event) => {
	// No skipWaiting here: a new version waits until the page asks (a 'SKIP_WAITING' message), so
	// the app never swaps its code under an open session.
	if (!active || !root) return;
	// Asked of the server, not of the browser's HTTP cache: the shell must be this version's.
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([new Request(SHELL, { cache: 'reload' }), ...[...ASSETS].map((url) => new Request(url, { cache: 'no-cache' }))])));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			if (!root) return;
			for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
			await sw.clients.claim();
		})()
	);
});

sw.addEventListener('message', (event) => {
	if (root && event.data?.type === 'SKIP_WAITING') void sw.skipWaiting();
});

sw.addEventListener('fetch', (event) => {
	if (!active || !root) return;
	const req = event.request;
	if (req.method !== 'GET') return;
	if (req.mode === 'navigate' && !ASSETS.has(new URL(req.url).pathname)) {
		// Offline too: the shell has no page to show for what the server makes.
		if (!answersWithShell(req.url, appRoot)) return;
		// The server answers every page path with the shell, so the cached one does at once, with
		// the headers (CSP) it came with. This version's cache: a waiting one has its own.
		event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(SHELL, { ignoreVary: true })) ?? fetch(req)));
	} else if (servedFromCache(req, sw.location.origin, ASSETS)) {
		// ignoreVary: a module script is a CORS request, the cached copy was not (`Vary: Origin`).
		event.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit ?? fetch(req)));
	}
});

// The app's database and session (backend/wasm.ts).
const DATABASE = 'harmony';
const SESSION = 'default';
// A push must show something soon, or the browser shows a text of its own.
const READ_MS = 5000;
const CONNECT_MS = 2000;

const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const onlyOneOf = perTag();
let ready: Promise<unknown> | undefined;

async function openReader(): Promise<Reader | undefined> {
	if (!push || !pushWasm) return;
	const url = new URL(pushWasm, appRoot).href;
	ready ??= push.default({ module_or_path: caches.match(url, { ignoreVary: true }).then((hit) => hit ?? fetch(url)) });
	try {
		await ready;
	} catch (e) {
		ready = undefined;
		throw e;
	}
	return push.PushReader.open(DATABASE, SESSION);
}

/** Runs `run` while holding the lock of the tab that runs the client, if none does; shortly, as a
 * tab that starts meanwhile waits for it. */
async function alone(run: () => Promise<void>): Promise<boolean> {
	return sw.navigator.locks.request(OWNER_LOCK, { ifAvailable: true }, async (lock) => !!lock && Promise.race([run().then(() => true), later(CONNECT_MS).then(() => false)]));
}

async function onScreen(tag: string): Promise<OnScreen | undefined> {
	const [shown] = await sw.registration.getNotifications({ tag });
	return shown?.data as OnScreen | undefined;
}

// Web Push (harmony-chat §2.21): the push carries only its kind and the ids. Who wrote and what is
// read here (`withContent`), and what cannot be read in time names the kind and nothing else. The
// server already applied mute and "mentions only".
sw.addEventListener('push', (event) => {
	let payload: unknown;
	try {
		payload = event.data?.json();
	} catch {
		// Not JSON: shown as the generic notification.
	}
	const show = async () => {
		const n = await withContent(payload, {
			host: root ? undefined : (hostOfScope(sw.registration.scope.slice(appRoot.length)) ?? 'unknown'),
			choice: readPushChoice,
			open: openReader,
			alone,
			onScreen,
			wait: () => later(READ_MS),
			// The reasons name no message, person or place.
			note: (why) => console.info('No content for a push:', String(why))
		});
		const url = new URL(n.url.replace(/^\//, ''), appRoot).pathname;
		const quiet = !!n.transient || !!n.again;
		const options = { body: n.body, tag: n.tag, renotify: !quiet, requireInteraction: !!n.sticky, silent: quiet, icon: new URL('icons/icon-192.png', appRoot).href, data: { url, from: n.from, last: n.last } } as NotificationOptions;
		await sw.registration.showNotification(n.title, options);
		// The end of a call replaces the ringing notification (a push must show something), then goes.
		if (n.transient) {
			await later(3000);
			for (const shown of await sw.registration.getNotifications({ tag: n.tag })) shown.close();
		}
	};
	event.waitUntil(onlyOneOf(notificationFor(payload).tag, show));
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url: string = event.notification.data?.url ?? new URL('./', appRoot).pathname;
	event.waitUntil(
		(async () => {
			const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			// The tab that runs the client, if one does.
			const locks = await sw.navigator.locks?.query().catch(() => undefined);
			const owner = locks?.held?.find((l) => l.name === OWNER_LOCK)?.clientId;
			const action = clickAction(windows, sw.location.origin, owner);
			if (action.type === 'open') {
				await sw.clients.openWindow(url);
				return;
			}
			const client = await windows[action.index].focus();
			// The open app navigates itself; no reload.
			client.postMessage({ type: 'OPEN_URL', url });
		})()
	);
});
