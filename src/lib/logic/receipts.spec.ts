// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `receipts.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import type { Message } from '../backend/types';
import { CHANNEL_CAP, Receipts, split } from './receipts.svelte';

const msg = (id: string, authorId: string, delivery: Message['delivery'] = 'sent'): Message => ({
	id,
	conversationId: 'c',
	authorId,
	content: '',
	createdAt: 0,
	reactions: [],
	attachments: [],
	delivery
});
const ids = (r: Receipts, list: Message[]) => Object.fromEntries([...r.under('c', list, 'me')].map(([k, v]) => [k, v.map((x) => x.user)]));

describe('read receipts', () => {
	it('a reader goes under the message they read up to', () => {
		const r = new Receipts();
		r.set('c', [{ user: 'bob', upTo: 'm2', at: 5 }]);
		expect(ids(r, [msg('m1', 'me'), msg('m2', 'me'), msg('m3', 'me')])).toEqual({ m2: ['bob'] });
	});

	it('a position on a message that is gone goes to the latest older one; older than all is not shown', () => {
		const r = new Receipts();
		r.set('c', [
			{ user: 'bob', upTo: 'm25', at: null },
			{ user: 'eve', upTo: 'm05', at: null }
		]);
		expect(ids(r, [msg('m10', 'me'), msg('m20', 'me'), msg('m30', 'me')])).toEqual({ m20: ['bob'] });
	});

	it('never me, never someone under their own message, never a message still sending', () => {
		const r = new Receipts();
		r.set('c', [
			{ user: 'me', upTo: 'm1', at: null },
			{ user: 'bob', upTo: 'm2', at: null }
		]);
		expect(ids(r, [msg('m1', 'bob'), msg('m2', 'bob')])).toEqual({});
		expect(ids(r, [msg('m1', 'x'), msg('m2', 'x', 'pending')])).toEqual({ m1: ['bob'] });
	});

	it('readers under a message are ordered by read time', () => {
		const r = new Receipts();
		r.set('c', [
			{ user: 'zed', upTo: 'm1', at: 1 },
			{ user: 'amy', upTo: 'm1', at: 9 },
			{ user: 'bob', upTo: 'm1', at: 1 }
		]);
		expect(ids(r, [msg('m1', 'x')])).toEqual({ m1: ['bob', 'zed', 'amy'] });
	});

	it('positions only move forward and a retraction removes them', () => {
		const r = new Receipts();
		r.apply('c', 'bob', 'm5', 1);
		r.apply('c', 'bob', 'm3', 2);
		expect(ids(r, [msg('m3', 'x'), msg('m5', 'x')])).toEqual({ m5: ['bob'] });
		r.apply('c', 'bob', null, null);
		expect(ids(r, [msg('m5', 'x')])).toEqual({});
	});

	it('the setting and the per-DM choice', () => {
		const r = new Receipts();
		expect(r.send).toBe(true);
		r.setSettings({ send: false, overrides: { d1: true } });
		expect(r.sendsIn('d1')).toBe(true);
		expect(r.sendsIn('d2')).toBe(false);
		expect(r.choice('d2')).toBeUndefined();
		r.setChoice('d1', null);
		expect(r.sendsIn('d1')).toBe(false);
	});

	it('a community channel caps the avatars, a DM shows everyone', () => {
		const list = Array.from({ length: 8 }, (_, i) => ({ user: 'u' + i, at: null }));
		expect(split(list, true)[0].length).toBe(CHANNEL_CAP);
		expect(split(list, true)[1]).toBe(3);
		expect(split(list, false)).toEqual([list, 0]);
	});
});
