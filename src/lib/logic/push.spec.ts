// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { clickAction, disablePush, enablePush, notificationFor, statusOf, type PushDeps, type PushKeys } from './push';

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
