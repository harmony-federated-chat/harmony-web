// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Web Push while the tab is closed (harmony-chat §2.21, §5.20). The page subscribes at the push
// service with the server's VAPID key and registers the subscription at the server; the service
// worker shows what a push carries. A push is content-free (§2.21.5): kind, community and channel
// id, so the notification names only the kind and opens the conversation. Which messages push at
// all (mute, mentions only) is decided by the server from the notification settings.
import { channelPath, dmPath } from './routes';
import type { Permission } from './notify';

export interface ShownPush {
	title: string;
	body: string;
	/** A newer push for the same channel replaces the one on screen. */
	tag: string;
	/** The path of the conversation, relative to the app's base. */
	url: string;
}

/** The notification for a decrypted push payload; anything not understood opens the app. */
export function notificationFor(raw: unknown): ShownPush {
	const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
	const channel = str(p.channel_id);
	const community = str(p.community_id);
	const title = ({ mention: 'You were mentioned', dm: 'New direct message', message: 'New message' } as Record<string, string>)[String(p.kind)];
	if (!title || !channel) return { title: 'Harmony', body: 'Open Harmony to see what is new.', tag: 'harmony', url: '/' };
	return { title, body: 'Open Harmony to read it.', tag: channel, url: community ? channelPath(community, channel) : dmPath(channel) };
}

export type ClickAction = { type: 'focus'; index: number } | { type: 'open' };

/** On a click: focus a window of the app if one is open, else open one. */
export function clickAction(windows: readonly { url: string }[], origin: string): ClickAction {
	const index = windows.findIndex((w) => new URL(w.url).origin === origin);
	return index >= 0 ? { type: 'focus', index } : { type: 'open' };
}

export type PushStatus = 'unsupported' | 'blocked' | 'off' | 'on';

export function statusOf(i: { supported: boolean; permission: Permission; subscribed: boolean }): PushStatus {
	if (!i.supported || i.permission === 'unsupported') return 'unsupported';
	if (i.permission === 'denied') return 'blocked';
	return i.permission === 'granted' && i.subscribed ? 'on' : 'off';
}

/** A browser push subscription as the server takes it (keys in base64url). */
export interface PushKeys {
	endpoint: string;
	p256dh: string;
	auth: string;
}

export interface PushDeps {
	supported: boolean;
	permission(): Permission;
	request(): Promise<Permission>;
	/** This device's browser subscription, if any. */
	current(): Promise<PushKeys | null>;
	subscribe(vapidKey: Uint8Array): Promise<PushKeys>;
	unsubscribe(): Promise<boolean>;
	vapidKey(): Promise<Uint8Array>;
	register(sub: PushKeys): Promise<{ id: string }>;
	list(): Promise<{ id: string; endpoint: string }[]>;
	remove(id: string): Promise<void>;
}

/** The state now. */
export async function pushStatus(d: PushDeps): Promise<PushStatus> {
	if (!d.supported) return 'unsupported';
	return statusOf({ supported: true, permission: d.permission(), subscribed: !!(await d.current()) });
}

/** Asks the permission (call from a click), subscribes and registers with the server. */
export async function enablePush(d: PushDeps): Promise<PushStatus> {
	if (!d.supported || d.permission() === 'unsupported') return 'unsupported';
	const permission = d.permission() === 'granted' ? 'granted' : await d.request();
	if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
	let sub = await d.current();
	const created = !sub;
	sub ??= await d.subscribe(await d.vapidKey());
	try {
		await d.register(sub);
	} catch (e) {
		if (created) await d.unsubscribe().catch(() => {});
		throw e;
	}
	return 'on';
}

/** Deletes this device's registration at the server and unsubscribes at the push service. */
export async function disablePush(d: PushDeps): Promise<void> {
	if (!d.supported) return;
	const sub = await d.current().catch(() => null);
	if (!sub) return;
	try {
		for (const s of await d.list()) if (s.endpoint === sub.endpoint) await d.remove(s.id);
	} catch {
		// Offline or already signed out: the server drops the subscription with the session.
	}
	await d.unsubscribe().catch(() => {});
}
