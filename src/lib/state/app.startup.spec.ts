// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The start: the app's frame shows once the person is known, and the lists fill in.

import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

const tick = () => new Promise((r) => setTimeout(r, 10));

/** Holds every call of a backend method until `open`. */
function hold(backend: MockBackend, name: 'listCommunities' | 'listMembers' | 'loadRail' | 'getReadStates' | 'approvalStatus' | 'loadPinnedChannels') {
	let open!: () => void;
	const gate = new Promise<void>((r) => (open = r));
	const real = (backend[name] as (...a: unknown[]) => Promise<unknown>).bind(backend);
	const spy = vi.spyOn(backend, name).mockImplementation((async (...a: unknown[]) => {
		await gate;
		return real(...a);
	}) as never);
	return { open, spy };
}

const fresh = () => {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	return { backend, app: new AppState(backend) };
};

describe('at the start', () => {
	it('is ready as soon as the person is known, and nothing is called empty or missing meanwhile', async () => {
		const { backend, app } = fresh();
		const lists = hold(backend, 'listCommunities');
		const started = app.init();
		await tick();
		expect(app.ready).toBe(true);
		expect(app.me).not.toBeNull();
		expect(app.filling).toBe(true);
		expect(app.empty).toBe(false);
		expect(app.arriving('anything')).toBe(true);
		lists.open();
		await started;
		expect(app.filling).toBe(false);
		expect(app.communities.length).toBeGreaterThan(0);
		expect(app.arriving('anything')).toBe(false);
	});

	it('takes a community as arrived once its channels and members are there', async () => {
		const { backend, app } = fresh();
		const members = hold(backend, 'listMembers');
		const started = app.init();
		await tick();
		const [c] = app.communities;
		expect(app.structure[c.id]).toBeDefined();
		expect(app.arriving(c.id)).toBe(true);
		members.open();
		await started;
		expect(app.arriving(c.id)).toBe(false);
	});

	it('loads the communities without waiting for the settings, and has the direct messages before', async () => {
		const { backend, app } = fresh();
		const rail = hold(backend, 'loadRail');
		const started = app.init();
		await tick();
		expect(app.dms.length).toBeGreaterThan(0);
		expect(app.structure[app.communities[0].id]).toBeDefined();
		rail.open();
		await started;
	});

	it('applies what arrives while the lists load after them', async () => {
		const { backend, app } = fresh();
		const reads = hold(backend, 'getReadStates');
		const started = app.init();
		await tick();
		const dm = (await backend.listDirectConversations()).conversations[0];
		backend['emit']({ type: 'conversation.created', conversation: { ...dm, id: 'dm-meanwhile' } });
		reads.open();
		await started;
		expect(app.dm('dm-meanwhile')).toBeDefined();
	});
});

/** A message of someone else, as the backend tells of it. */
const incoming = (conversationId: string, id: string) => ({ type: 'message.created' as const, message: { id, conversationId, authorId: 'u-bo', content: 'hi', createdAt: Date.now(), attachments: [] } as never });

describe('while a community is still loading', () => {
	it('what arrives is applied at once, and only what concerns that community waits for it', async () => {
		const { backend, app } = fresh();
		const members = hold(backend, 'listMembers');
		const started = app.init();
		await tick();
		const [c] = app.communities;
		const channel = app.structure[c.id].channels[0].id;
		const dm = app.dms[0];
		const before = app.unreadFor(dm.id).unread;
		expect(app.filling).toBe(false);
		expect(app.arriving(c.id)).toBe(true);
		backend['emit'](incoming(dm.id, 'zzzz-new'));
		backend['emit']({ type: 'channel.deleted', communityId: c.id, channelId: channel });
		expect(app.unreadFor(dm.id).unread).toBe(before + 1);
		expect(app.structure[c.id].channels.map((x) => x.id)).toContain(channel);
		members.open();
		await started;
		expect(app.structure[c.id].channels.map((x) => x.id)).not.toContain(channel);
		expect(app.arriving(c.id)).toBe(false);
	});

	it('does not count a message that was read already', async () => {
		const { backend, app } = fresh();
		await app.init();
		const dm = app.dms[0];
		app.readStates = { ...app.readStates, [dm.id]: { conversationId: dm.id, lastReadId: 'zzzz-5', unread: 0, mentions: 0 } };
		backend['emit'](incoming(dm.id, 'zzzz-4'));
		backend['emit'](incoming(dm.id, 'zzzz-5'));
		expect(app.unreadFor(dm.id).unread).toBe(0);
	});
});

describe('during the start', () => {
	it('pins are not saved before they have loaded, nor when loading them failed', async () => {
		for (const fails of [false, true]) {
			const { backend, app } = fresh();
			if (fails) vi.spyOn(backend, 'loadPinnedChannels').mockRejectedValue(new Error('offline'));
			const pins = fails ? null : hold(backend, 'loadPinnedChannels');
			const save = vi.spyOn(backend, 'savePinnedChannels');
			const started = app.init();
			await tick();
			const [c] = app.communities;
			await app.prefs.pinChannel(c.id, app.structure[c.id].channels[0].id);
			expect(save).not.toHaveBeenCalled();
			expect(app.error).toContain('not saved');
			pins?.open();
			await started;
		}
	});

	it('the frame waits until it is known whether this device is approved', async () => {
		const { backend, app } = fresh();
		const approval = hold(backend, 'approvalStatus');
		const started = app.init();
		await tick();
		expect(app.ready).toBe(false);
		approval.open();
		await started;
		expect(app.ready).toBe(true);
	});

	it('signing out stops the loading', async () => {
		const { backend, app } = fresh();
		const reads = hold(backend, 'getReadStates');
		const started = app.init();
		await tick();
		await app.logout();
		reads.open();
		await started;
		expect(app.me).toBeNull();
		expect(app.dms).toEqual([]);
		expect(app.readStates).toEqual({});
		expect(app.filling).toBe(false);
	});

	function storage() {
		const m = new Map<string, string>();
		vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() });
	}

	it('lanes opened while loading stay, beside those left last time, also of a community still loading', async () => {
		storage();
		const first = fresh();
		await first.app.init();
		const [c] = first.app.communities;
		const [a, b] = first.app.structure[c.id].channels.map((x) => x.id);
		const main = { community: null, channel: first.app.dms[0].id };
		first.app.lanes.width = 2400;
		first.app.lanes.enter(main);
		first.app.lanes.openPlace({ community: c.id, channel: b }, 'beside');

		const { backend, app } = fresh();
		const rail = hold(backend, 'loadRail');
		const members = hold(backend, 'listMembers');
		const started = app.init();
		await tick();
		app.lanes.width = 2400;
		app.lanes.enter(main);
		app.lanes.openPlace({ community: c.id, channel: a }, 'beside');
		rail.open();
		await tick();
		const beside = () => app.lanes.extras.list.map((x) => x.place.channel).sort();
		expect(beside()).toEqual([a, b].sort());
		expect(new Set(app.lanes.extras.list.map((x) => x.id)).size).toBe(2);
		expect(app.lanes.lanes.extras()).toHaveLength(2);
		members.open();
		await started;
		expect(beside()).toEqual([a, b].sort());
		vi.unstubAllGlobals();
	});
});
