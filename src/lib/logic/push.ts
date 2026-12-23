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
	/** An incoming call: stays on screen until answered or ended (harmony-voice §3.5). */
	sticky?: boolean;
	/** Replaces a notification and closes itself after a moment (the end of a call). */
	transient?: boolean;
}

/** The notification for a decrypted push payload; anything not understood opens the app. */
export function notificationFor(raw: unknown): ShownPush {
	const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
	const channel = str(p.channel_id);
	const community = str(p.community_id);
	const call = str(p.call_id);
	if (channel && call && p.kind === 'call') return { title: 'Incoming call', body: 'Open Harmony to answer.', tag: `call:${call}`, url: dmPath(channel), sticky: true };
	if (channel && call && p.kind === 'call_end') return { title: 'Call ended', body: '', tag: `call:${call}`, url: dmPath(channel), transient: true };
	const title = ({ mention: 'You were mentioned', dm: 'New direct message', message: 'New message' } as Record<string, string>)[String(p.kind)];
	if (!title || !channel) return { title: 'Harmony', body: 'Open Harmony to see what is new.', tag: 'harmony', url: '/' };
	return { title, body: 'Open Harmony to read it.', tag: channel, url: community ? channelPath(community, channel) : dmPath(channel) };
}

export type ClickAction = { type: 'focus'; index: number } | { type: 'open' };

/** The Web Lock of the tab that runs the client: one per origin, as one account per browser
 * profile for now. The service worker looks for its holder. */
export const OWNER_LOCK = 'harmony.owner';

/** On a click: focus a window of the app if one is open, else open one. */
export function clickAction(
	windows: readonly { url: string; id?: string }[],
	origin: string,
	/** The id of the window that runs the client, if one does. */
	owner?: string
): ClickAction {
	const ours = (w: { url: string }) => new URL(w.url).origin === origin;
	const owned = owner ? windows.findIndex((w) => w.id === owner && ours(w)) : -1;
	const index = owned >= 0 ? owned : windows.findIndex(ours);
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

// One registration per other server. A browser gives one push subscription per service-worker
// registration, bound to one VAPID key, so the home server keeps the root registration and every
// other server gets its own registration of the same worker, under its own scope (spec §2.21.1:
// each host sends the push itself).

/** The scope (relative to the app's base) of the extra worker registration for a server. */
export function pushScope(host: string): string {
	const slug = host.toLowerCase().replace(/[^a-z0-9.-]/g, (c) => `_${c.charCodeAt(0).toString(16)}`);
	return `push/${slug}/`;
}

export interface PushSpace {
	host: string;
	kind: 'community' | 'dm' | 'folder';
	id: string;
}

/** A server to register at; `anchor` is a community or DM on it (the core routes by it). */
export interface PushTarget {
	host: string;
	anchor: string;
}

type Setting = { level: 'all' | 'mentions' | 'none' | null; mutedUntil: number | null };

const muted = (s: Setting | undefined, now: number) => !!s && (s.level === 'none' || (s.mutedUntil !== null && s.mutedUntil > now));

/** The servers other than home where something is not muted: pushes are wanted from them. */
export function pushTargets(
	home: string,
	spaces: readonly PushSpace[],
	settings: { communities: Record<string, Setting>; channels: Record<string, Setting> },
	now: number
): PushTarget[] {
	const out = new Map<string, PushTarget>();
	for (const s of spaces) {
		if (s.kind === 'folder' || s.host.toLowerCase() === home.toLowerCase()) continue;
		const key = s.host.toLowerCase();
		if (out.has(key)) continue;
		if (muted(s.kind === 'community' ? settings.communities[s.id] : settings.channels[s.id], now)) continue;
		out.set(key, { host: s.host, anchor: s.id });
	}
	return [...out.values()];
}

export function diffScopes(desired: readonly string[], existing: readonly string[]): { add: string[]; remove: string[] } {
	return { add: desired.filter((s) => !existing.includes(s)), remove: existing.filter((s) => !desired.includes(s)) };
}

export interface HostPushDeps {
	/** The scopes of the extra registrations this browser holds. */
	existing(): Promise<string[]>;
	/** Registers the worker under the server's scope, subscribes with its key and registers at it. */
	ensure(target: PushTarget): Promise<void>;
	/** Deletes the server-side registration, unsubscribes and unregisters the scope. */
	drop(scope: string): Promise<void>;
}

/** Makes the extra registrations match `targets` (an empty list removes them all). */
export async function syncHostPush(d: HostPushDeps, targets: readonly PushTarget[]): Promise<void> {
	const byScope = new Map(targets.map((t) => [pushScope(t.host), t]));
	const { add, remove } = diffScopes([...byScope.keys()], await d.existing());
	for (const scope of remove) await d.drop(scope).catch(() => {});
	for (const scope of add) await d.ensure(byScope.get(scope)!).catch(() => {});
}

/**
 * Re-syncs push when the set of DMs changes (a DM on a new server needs its registration right
 * away). Bursts are debounced; the first list is skipped (the sync after loading covers it).
 */
export function dmPushTrigger(run: () => void, delayMs = 1000) {
	let seen: string | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	return {
		dmsChanged(ids: readonly string[]) {
			const key = [...ids].sort().join('\n');
			const first = seen === null;
			const same = key === seen;
			seen = key;
			if (first || same) return;
			clearTimeout(timer);
			timer = setTimeout(run, delayMs);
		}
	};
}
