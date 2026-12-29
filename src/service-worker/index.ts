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
import { answerPush, hostOfScope, openAt, perTag, sharedReader, turns, withContent, type OnScreen, type Reader } from '../lib/logic/push-content';
import { readPushChoice, readTold, saveTold, toldMark } from '../lib/logic/push-setting';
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
const SHELLS = 'harmony-shell-';
const CACHE = `${SHELLS}${version}`;
// Every page path is answered with the same single-page shell, so the one cached `/` stands in for all.
const SHELL = new URL('./', appRoot).pathname;
// The manifest paths are relative to the base path; the worker's scope is that base.
const ASSETS = new Set<string>([...immutable, ...assets].map((a) => new URL(a.path, appRoot).pathname));
// Not among them: 5 MB that only devices with notifications need (`cachedPushWasm`).
const PUSH_WASM = pushWasm && new URL(pushWasm, appRoot);
if (PUSH_WASM) ASSETS.delete(PUSH_WASM.pathname);
// In `vite dev` there is no build output: the worker then stays out of the way.
const active = immutable.length > 0;
// Besides the root registration (the offline app), the same script is registered under
// `push/<server>/` only to hold that server's push subscription: no caching, no fetch handling.
const root = sw.registration.scope === appRoot;

sw.addEventListener('install', (event) => {
	// No skipWaiting here: a new version waits until the page asks (a message), so
	// the app never swaps its code under an open session.
	if (!active || !root) return;
	// Asked of the server, not of the browser's HTTP cache: the shell must be this version's.
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll([new Request(SHELL, { cache: 'reload' }), ...[...ASSETS].map((url) => new Request(url, { cache: 'no-cache' }))]);
			// A device with notifications gets the new version's reader now, not at its first push.
			if (await sw.registration.pushManager?.getSubscription().catch(() => null)) await cachedPushWasm().catch(() => {});
		})()
	);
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

/** Takes over from the version before. The browser waits with that for as long as the old worker has
 * something under way, on a phone for minutes. The old one then answers with this version's shell
 * until it goes, so that the page that loads again (`TAKE_OVER_MS` in state/pwa) is the new one. */
async function takeOver() {
	void sw.skipWaiting();
	await later(1500);
	if (!sw.registration.waiting) return;
	const shell = await (await caches.open(CACHE)).match(SHELL, { ignoreVary: true });
	if (!shell) return;
	for (const key of await caches.keys()) if (key.startsWith(SHELLS) && key !== CACHE) await (await caches.open(key)).put(SHELL, shell.clone());
}

sw.addEventListener('message', (event) => {
	if (root && event.data?.type === 'SKIP_WAITING') event.waitUntil(takeOver());
	// A page asks whether this is the version it runs itself.
	if (event.data?.type === 'VERSION') event.ports[0]?.postMessage(version);
	// An app that just started: other tabs would lose the files of their version.
	if (root && event.data?.type === 'SKIP_WAITING_IF_ALONE') {
		event.waitUntil(
			sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
				if (open.length <= 1) return takeOver();
			})
		);
	}
	// Notifications were turned on.
	if (root && event.data?.type === 'PUSH_ON') event.waitUntil(cachedPushWasm().catch(() => {}));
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
// The longest a push may keep this worker busy, with the first load of the reader.
const PUSH_MS = 30_000;
// The core gives up a little before. A tab that waits for the lock for a second says that the app is
// open somewhere else.
const CONNECT_MS = 950;
// Held by the worker that signs in: each other server has a worker of its own.
const WORKER_LOCK = 'harmony.push';

const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const onlyOneOf = perTag();
const turn = turns(2);
let ready: Promise<unknown> | undefined;

/** The reader's module, kept with this version's files from the first time on. */
async function cachedPushWasm(): Promise<Response> {
	if (!PUSH_WASM) throw new Error('this build has no reader');
	const cache = await caches.open(CACHE);
	const kept = await cache.match(PUSH_WASM, { ignoreVary: true });
	if (kept) return kept;
	const fetched = await fetch(PUSH_WASM);
	if (!fetched.ok) throw new Error('the reader did not load');
	await cache.put(PUSH_WASM, fetched.clone());
	return fetched;
}

async function openReader(): Promise<Reader | undefined> {
	if (!push || !pushWasm) return;
	ready ??= push.default({ module_or_path: cachedPushWasm() });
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
	return sw.navigator.locks.request(WORKER_LOCK, { signal: AbortSignal.timeout(READ_MS) }, () =>
		sw.navigator.locks.request(OWNER_LOCK, { ifAvailable: true }, async (lock) => !!lock && Promise.race([run().then(() => true), later(CONNECT_MS).then(() => false)]))
	);
}

const use = sharedReader(() => openAt(openReader, root ? undefined : (hostOfScope(sw.registration.scope.slice(appRoot.length)) ?? 'unknown'), alone));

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
		// A sign-out from here on leaves nothing told.
		const mark = toldMark().catch(() => undefined);
		const n = await withContent(payload, {
			choice: readPushChoice,
			use,
			turn,
			onScreen,
			told: readTold,
			tell: async (tag, id) => saveTold(tag, id, await mark),
			wait: () => later(READ_MS),
			// May name a channel and a server; it stays in the console of this browser.
			note: (why) => console.info('No content for a push:', String(why))
		});
		const url = new URL(n.url.replace(/^\//, ''), appRoot).pathname;
		const quiet = !!n.transient || !!n.again;
		const options = { body: n.body, tag: n.tag, renotify: !quiet, requireInteraction: !!n.sticky, silent: quiet, icon: new URL('icons/icon-192.png', appRoot).href, data: { url, from: n.from, last: n.last } } as NotificationOptions;
		await sw.registration.showNotification(n.title, options);
		// Kept only for what was shown, and waited for shortly: the next push of the tag reads it.
		if (n.tell) await Promise.race([n.tell(), later(1000)]);
		// The end of a call replaces the ringing notification (a push must show something), then goes.
		if (n.transient) {
			await later(3000);
			for (const shown of await sw.registration.getNotifications({ tag: n.tag })) shown.close();
		}
	};
	// A first push may show before the reader is there: the next one finds it.
	// Not for ever: a new version takes over only when nothing is under way here.
	event.waitUntil(Promise.race([answerPush(onlyOneOf, notificationFor(payload).tag, show, () => ready), later(PUSH_MS)]));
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
