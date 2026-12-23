// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { clickAction, dmPushTrigger, diffScopes, disablePush, enablePush, notificationFor, pushScope, pushTargets, statusOf, syncHostPush, type PushDeps, type PushKeys } from './push';

describe('the notification a push shows', () => {
	it('names the kind and nothing else, and opens the channel', () => {
		expect(notificationFor({ v: 1, kind: 'mention', community_id: 'g1', channel_id: 'c1' })).toEqual({
			title: 'You were mentioned',
			body: 'Open Harmony to read it.',
			tag: 'c1',
			url: '/channels/g1/c1'
		});
		const dm = notificationFor({ v: 1, kind: 'dm', channel_id: 'd 1' });
		expect(dm.title).toBe('New direct message');
		expect(dm.url).toBe('/channels/@me/d%201');
		expect(notificationFor({ v: 1, kind: 'message', community_id: 'g1', channel_id: 'c1' }).title).toBe('New message');
	});

	it('is generic and opens the app for a payload it does not understand', () => {
		for (const raw of [null, undefined, 'x', {}, { v: 1, kind: 'call' }]) {
			const n = notificationFor(raw);
			expect(n.title).toBe('Harmony');
			expect(n.url).toBe('/');
			expect(n.tag).toBe('harmony');
		}
	});

	it('never carries more than the payload has', () => {
		const n = notificationFor({ v: 1, kind: 'message', community_id: 'g1', channel_id: 'c1', text: 'secret', sender: 'bob' });
		expect(JSON.stringify(n)).not.toMatch(/secret|bob/);
	});
});

describe('a click on the notification', () => {
	const origin = 'https://app.example';
	it('focuses an open window of the app and tells it where to go', () => {
		const wins = [{ url: 'https://other.example/' }, { url: `${origin}/channels/@me` }];
		expect(clickAction(wins, origin)).toEqual({ type: 'focus', index: 1 });
	});
	it('opens a window when the app is closed', () => {
		expect(clickAction([], origin)).toEqual({ type: 'open' });
		expect(clickAction([{ url: 'https://other.example/' }], origin)).toEqual({ type: 'open' });
	});
});

describe('the state of the device', () => {
	it('is unsupported without the APIs, blocked when denied, on only with a subscription', () => {
		expect(statusOf({ supported: false, permission: 'granted', subscribed: true })).toBe('unsupported');
		expect(statusOf({ supported: true, permission: 'denied', subscribed: false })).toBe('blocked');
		expect(statusOf({ supported: true, permission: 'default', subscribed: false })).toBe('off');
		expect(statusOf({ supported: true, permission: 'granted', subscribed: false })).toBe('off');
		expect(statusOf({ supported: true, permission: 'granted', subscribed: true })).toBe('on');
	});
});

const keys: PushKeys = { endpoint: 'https://push.example/a', p256dh: 'P', auth: 'A' };

function deps(over: Partial<PushDeps> = {}): PushDeps {
	return {
		supported: true,
		permission: () => 'default',
		request: vi.fn(async () => 'granted' as const),
		current: vi.fn(async () => null),
		subscribe: vi.fn(async () => keys),
		unsubscribe: vi.fn(async () => true),
		vapidKey: vi.fn(async () => new Uint8Array([4, 1])),
		register: vi.fn(async () => ({ id: 's1' })),
		list: vi.fn(async () => []),
		remove: vi.fn(async () => {}),
		...over
	};
}

describe('turning notifications on', () => {
	it('asks the permission, subscribes with the server key and registers', async () => {
		const d = deps();
		expect(await enablePush(d)).toBe('on');
		expect(d.request).toHaveBeenCalled();
		expect(d.subscribe).toHaveBeenCalledWith(new Uint8Array([4, 1]));
		expect(d.register).toHaveBeenCalledWith(keys);
	});
	it('does not subscribe when the user refuses', async () => {
		const d = deps({ request: vi.fn(async () => 'denied' as const) });
		expect(await enablePush(d)).toBe('blocked');
		expect(d.subscribe).not.toHaveBeenCalled();
		expect(d.register).not.toHaveBeenCalled();
	});
	it('does not ask again once granted, and reuses the subscription', async () => {
		const d = deps({ permission: () => 'granted', current: vi.fn(async () => keys) });
		expect(await enablePush(d)).toBe('on');
		expect(d.request).not.toHaveBeenCalled();
		expect(d.subscribe).not.toHaveBeenCalled();
		expect(d.register).toHaveBeenCalledWith(keys);
	});
	it('takes the subscription back when the server refuses it', async () => {
		const d = deps({ register: vi.fn(async () => { throw new Error('VALIDATION_FAILED'); }) });
		await expect(enablePush(d)).rejects.toThrow('VALIDATION_FAILED');
		expect(d.unsubscribe).toHaveBeenCalled();
	});
	it('is unsupported without the APIs', async () => {
		const d = deps({ supported: false });
		expect(await enablePush(d)).toBe('unsupported');
		expect(d.request).not.toHaveBeenCalled();
	});
});

describe('turning notifications off (and signing out)', () => {
	it('deletes the registration of this device, then unsubscribes', async () => {
		const d = deps({
			current: vi.fn(async () => keys),
			list: vi.fn(async () => [{ id: 'x', endpoint: 'https://push.example/other' }, { id: 's1', endpoint: keys.endpoint }])
		});
		await disablePush(d);
		expect(d.remove).toHaveBeenCalledTimes(1);
		expect(d.remove).toHaveBeenCalledWith('s1');
		expect(d.unsubscribe).toHaveBeenCalled();
	});
	it('unsubscribes even when the server cannot be reached', async () => {
		const d = deps({ current: vi.fn(async () => keys), list: vi.fn(async () => { throw new Error('offline'); }) });
		await disablePush(d);
		expect(d.unsubscribe).toHaveBeenCalled();
	});
	it('does nothing without a subscription', async () => {
		const d = deps();
		await disablePush(d);
		expect(d.list).not.toHaveBeenCalled();
		expect(d.unsubscribe).not.toHaveBeenCalled();
	});
});

describe('push on every server', () => {
	const none = { communities: {}, channels: {} };
	it('names the scope of a server stably and URL-safe', () => {
		expect(pushScope('b.localhost:8443')).toBe('push/b.localhost_3a8443/');
		expect(pushScope('B.Localhost:8443')).toBe(pushScope('b.localhost:8443'));
		expect(pushScope('x.example')).toBe('push/x.example/');
	});

	it('targets every other server the account has a community or DM on', () => {
		const spaces = [
			{ host: 'a.test', kind: 'community' as const, id: 'c0' },
			{ host: 'b.test', kind: 'community' as const, id: 'c1' },
			{ host: 'b.test', kind: 'dm' as const, id: 'd1' },
			{ host: 'C.test', kind: 'dm' as const, id: 'd2' },
			{ host: 'b.test', kind: 'folder' as const, id: 'f' }
		];
		expect(pushTargets('a.test', spaces, none, 0)).toEqual([
			{ host: 'b.test', anchor: 'c1' },
			{ host: 'C.test', anchor: 'd2' }
		]);
	});

	it('skips a server where everything is muted, and anchors on an unmuted space', () => {
		const spaces = [
			{ host: 'b.test', kind: 'community' as const, id: 'c1' },
			{ host: 'b.test', kind: 'dm' as const, id: 'd1' },
			{ host: 'c.test', kind: 'community' as const, id: 'c2' }
		];
		const s = {
			communities: { c1: { level: 'none' as const, mutedUntil: null }, c2: { level: null, mutedUntil: 500 } },
			channels: {}
		};
		expect(pushTargets('a.test', spaces, s, 100)).toEqual([{ host: 'b.test', anchor: 'd1' }]);
		expect(pushTargets('a.test', spaces, s, 600).map((t) => t.host)).toEqual(['b.test', 'c.test']);
	});

	it('diffs desired against existing scopes', () => {
		expect(diffScopes(['push/a/', 'push/b/'], ['push/b/', 'push/c/'])).toEqual({ add: ['push/a/'], remove: ['push/c/'] });
	});

	it('syncs: adds missing registrations and drops stale ones', async () => {
		const calls: string[] = [];
		const d = {
			existing: async () => ['push/gone/'],
			ensure: async (t: { host: string }) => void calls.push(`ensure ${t.host}`),
			drop: async (scope: string) => void calls.push(`drop ${scope}`)
		};
		await syncHostPush(d, [{ host: 'new', anchor: 'c' }]);
		expect(calls.sort()).toEqual(['drop push/gone/', 'ensure new']);
		calls.length = 0;
		await syncHostPush(d, []);
		expect(calls).toEqual(['drop push/gone/']);
	});
});

describe('syncing push when the DM list changes', () => {
	it('syncs once, debounced, when a DM is added or removed; not for an unchanged list', () => {
		vi.useFakeTimers();
		const run = vi.fn();
		const t = dmPushTrigger(run, 100);
		t.dmsChanged(['d1']); // the first list is covered by the sync after loading
		t.dmsChanged(['d1']);
		vi.advanceTimersByTime(500);
		expect(run).not.toHaveBeenCalled();
		t.dmsChanged(['d1', 'd2']);
		t.dmsChanged(['d2', 'd1', 'd3']);
		vi.advanceTimersByTime(500);
		expect(run).toHaveBeenCalledTimes(1);
		t.dmsChanged(['d2', 'd3']);
		vi.advanceTimersByTime(500);
		expect(run).toHaveBeenCalledTimes(2);
		vi.useRealTimers();
	});
});

describe('call pushes', () => {
	it('a call push rings: it opens the DM, stays until answered and is tagged by the call', () => {
		expect(notificationFor({ v: 1, kind: 'call', channel_id: 'd 1', call_id: 'k1' })).toEqual({
			title: 'Incoming call',
			body: 'Open Harmony to answer.',
			tag: 'call:k1',
			url: '/channels/@me/d%201',
			sticky: true
		});
	});

	it('call_end replaces it with a notification that closes itself', () => {
		expect(notificationFor({ v: 1, kind: 'call_end', channel_id: 'd1', call_id: 'k1' })).toMatchObject({ title: 'Call ended', tag: 'call:k1', transient: true });
	});
});

describe('a click on a notification', () => {
	const at = (id: string, url = 'https://chat.example/x') => ({ id, url });

	it('focuses the tab that runs the client', () => {
		const windows = [at('a'), at('b')];
		expect(clickAction(windows, 'https://chat.example', 'b')).toEqual({ type: 'focus', index: 1 });
		expect(clickAction(windows, 'https://chat.example', 'gone')).toEqual({ type: 'focus', index: 0 });
		expect(clickAction(windows, 'https://chat.example')).toEqual({ type: 'focus', index: 0 });
	});
});
