// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The page's side of Web Push: the browser adapter of `PushDeps` (not imported by the service worker).
import type { PushDeps, PushKeys } from './push';

/** What the browser adapter needs of the backend (the home server's push endpoints, §5.20). */
export interface PushBackend {
	pushVapidKey(): Promise<Uint8Array>;
	pushRegister(sub: PushKeys): Promise<{ id: string }>;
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
