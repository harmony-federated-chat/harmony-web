// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The page's side of Web Push: the browser adapter of `PushDeps` (not imported by the service worker).
import { pushScope, type HostPushDeps, type PushDeps, type PushKeys, type PushTarget } from './push';

/** What the browser adapter needs of the backend (the home server's push endpoints, §5.20). */
export interface PushBackend {
	pushVapidKey(anchor?: string): Promise<Uint8Array>;
	pushRegister(sub: PushKeys, anchor?: string): Promise<{ id: string }>;
	pushList(): Promise<{ id: string; endpoint: string }[]>;
	pushRemove(id: string): Promise<void>;
}

/**
 * Push on this browser through the service worker. A browser holds one subscription per worker
 * and it is bound to one VAPID key, so a device is registered at the home server only.
 */
export function browserPush(backend: PushBackend): PushDeps {
	const supported =
		typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof PushManager !== 'undefined' && typeof Notification !== 'undefined';
	const manager = async () => {
		const reg = await navigator.serviceWorker.getRegistration();
		if (!reg) throw new Error('The offline app is not active in this browser.');
		return reg.pushManager;
	};
	const keysOf = (sub: globalThis.PushSubscription): PushKeys => {
		const j = sub.toJSON();
		return { endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' };
	};
	return {
		supported,
		permission: () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission),
		request: () => Notification.requestPermission(),
		current: async () => {
			const sub = await (await manager()).getSubscription();
			return sub ? keysOf(sub) : null;
		},
		subscribe: async (key) => keysOf(await (await manager()).subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource })),
		unsubscribe: async () => (await (await (await manager()).getSubscription())?.unsubscribe()) ?? false,
		vapidKey: () => backend.pushVapidKey(),
		register: (sub) => backend.pushRegister(sub),
		list: () => backend.pushList(),
		remove: (id) => backend.pushRemove(id)
	};
}

/** Closes what the worker shows: the notifications of one conversation, or all of them, but not
 * those of the registration `except`. */
export async function closeShown(tag?: string, except?: ServiceWorkerRegistration): Promise<void> {
	if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
	for (const reg of await navigator.serviceWorker.getRegistrations()) {
		if (reg !== except) for (const n of await reg.getNotifications(tag ? { tag } : undefined)) n.close();
	}
}

/** Has the worker fetch what it reads messages with, before the first push. */
export async function preparePush(): Promise<void> {
	(await navigator.serviceWorker.getRegistration())?.active?.postMessage({ type: 'PUSH_ON' });
}

/** Shows a notification of an open tab in place of the worker's of the same conversation, which a
 * browser does not replace with it by itself. */
export function showOwn(title: string, options: { body: string; tag: string }, path: string, onclick: () => void): void {
	let own: Notification;
	try {
		own = new Notification(title, options);
	} catch {
		// Chrome on Android lets only the worker show one: that replaces its own, and its click opens
		// the path.
		void (async () => {
			const reg = await navigator.serviceWorker.getRegistration();
			await closeShown(options.tag, reg);
			await reg?.showNotification(title, { ...options, renotify: true, data: { url: new URL(path.replace(/^\//, ''), reg.scope).pathname } } as NotificationOptions);
		})().catch(() => {});
		return;
	}
	void closeShown(options.tag).catch(() => {});
	own.onclick = () => {
		onclick();
		own.close();
	};
}

const PREFIX = 'push/';
// The app's root scope: that of the registration that controls the page, which is not one of ours.
async function appRoot(): Promise<string> {
	const regs = await navigator.serviceWorker.getRegistrations();
	const root = regs.filter((r) => location.href.startsWith(r.scope) && !r.scope.includes('/push/')).sort((a, b) => a.scope.length - b.scope.length)[0];
	if (!root) throw new Error('The offline app is not active in this browser.');
	return root.scope;
}

/** The registrations of the worker under the per-server scopes (not the app's root one). */
async function extraRegistrations(): Promise<ServiceWorkerRegistration[]> {
	const base = await appRoot();
	return (await navigator.serviceWorker.getRegistrations()).filter((r) => r.scope.startsWith(base + PREFIX));
}

/**
 * Push at the servers other than home: one more registration of the same worker script per
 * server, under its own scope (it does no offline work there, see the worker), subscribed with
 * that server's key and registered at it.
 */
export function browserHostPush(backend: PushBackend): HostPushDeps {
	const scopeOf = (r: ServiceWorkerRegistration, base: string) => r.scope.slice(base.length);
	const manager = (r: ServiceWorkerRegistration) => r.pushManager;
	const keysOf = (sub: globalThis.PushSubscription): PushKeys => {
		const j = sub.toJSON();
		return { endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' };
	};
	return {
		existing: async () => {
			const base = await appRoot();
			return (await extraRegistrations()).map((r) => scopeOf(r, base));
		},
		ensure: async (t: PushTarget) => {
			const base = await appRoot();
			const root = await navigator.serviceWorker.getRegistration(base);
			const script = root?.active?.scriptURL ?? root?.waiting?.scriptURL ?? root?.installing?.scriptURL;
			if (!script) throw new Error('The offline app is not active in this browser.');
			const reg = await navigator.serviceWorker.register(script, { scope: base + pushScope(t.host) });
			// A subscription needs an active worker.
			if (!reg.active) {
				const w = reg.installing ?? reg.waiting;
				if (w) await new Promise<void>((ok) => (w.state === 'activated' ? ok() : w.addEventListener('statechange', () => w.state === 'activated' && ok())));
			}
			const sub = (await manager(reg).getSubscription()) ?? (await manager(reg).subscribe({ userVisibleOnly: true, applicationServerKey: (await backend.pushVapidKey(t.anchor)) as BufferSource }));
			await backend.pushRegister(keysOf(sub), t.anchor);
		},
		drop: async (scope: string) => {
			const base = await appRoot();
			const reg = (await extraRegistrations()).find((r) => scopeOf(r, base) === scope);
			if (!reg) return;
			const sub = await manager(reg).getSubscription();
			if (sub) {
				try {
					for (const s of await backend.pushList()) if (s.endpoint === sub.endpoint) await backend.pushRemove(s.id);
				} catch {
					// Offline or signed out already: the server drops it with the session.
				}
				await sub.unsubscribe().catch(() => {});
			}
			await reg.unregister();
		}
	};
}
