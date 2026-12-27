// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The start: the app's frame shows once the person is known, and the lists fill in.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

const tick = () => new Promise((r) => setTimeout(r, 10));

/** Holds every call of a backend method until `open`. */
function hold(backend: MockBackend, name: 'waitingSignIns' | 'listCommunities' | 'listChannels' | 'listMembers' | 'loadRail' | 'getReadStates' | 'approvalStatus' | 'loadPinnedChannels') {
	let open!: () => void;
	let fail!: () => void;
	const gate = new Promise<void>((r, no) => ((open = r), (fail = () => no(new Error('offline')))));
	gate.catch(() => {});
	const real = (backend[name] as (...a: unknown[]) => Promise<unknown>).bind(backend);
	const spy = vi.spyOn(backend, name).mockImplementation((async (...a: unknown[]) => {
		await gate;
		return real(...a);
	}) as never);
	return { open, fail, spy };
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

describe('notifications of a community that is not in yet', () => {
	afterEach(() => vi.unstubAllGlobals());

	/** Starts with the channels or the members of the communities held back, and notifications on. */
	async function begin(part: 'listChannels' | 'listMembers') {
		const probe = new MockBackend({ latencyMs: 0, simulate: false });
		const [c] = await probe.listCommunities();
		const channel = (await probe.listChannels(c.id)).channels[1].id;
		const { backend, app } = fresh();
		// A role id as a server gives them: the mock's cannot be mentioned.
		const role = 'r1';
		const listed = backend.listMembers.bind(backend);
		backend.listMembers = async (id) => {
			const found = await listed(id);
			return { ...found, members: found.members.map((x) => (x.userId === 'u-me' ? { ...x, roleIds: [...x.roleIds, role] } : x)) };
		};
		const gate = hold(backend, part);
		const shown: { title: string; body: string }[] = [];
		vi.stubGlobal(
			'Notification',
			Object.assign(
				function (title: string, o: { body: string }) {
					shown.push({ title, body: o.body });
					return { close() {} };
				},
				{ permission: 'granted' }
			)
		);
		const started = app.init();
		await tick();
		app.prefs.permission = 'granted';
		const level = (l: 'all' | 'mentions') => app.prefs.notif.apply({ scope: 'channel', id: channel, setting: { level: l, mutedUntil: null } });
		const say = (id: string, content: string) =>
			backend['emit']({ type: 'message.created', message: { id, conversationId: channel, authorId: 'u-bo', content, createdAt: Date.now(), attachments: [] } as never });
		const open = async () => {
			gate.open();
			await started;
		};
		return { backend, app, gate, c, channel, role, shown, level, say, open };
	}

	it('counts a role mention and notifies for it once the members are in', async () => {
		const t = await begin('listMembers');
		t.level('mentions');
		const before = t.app.unreadFor(t.channel);
		t.say('zzzz-1', `<@&${t.role}> look`);
		t.say('zzzz-2', 'nothing');
		expect(t.shown).toEqual([]);
		await t.open();
		expect(t.shown).toHaveLength(1);
		expect(t.shown[0].body).toContain('look');
		expect(t.app.unreadFor(t.channel).unread).toBe(before.unread + 2);
		expect(t.app.unreadFor(t.channel).mentions).toBe(before.mentions + 1);
	});

	it('notifies once per channel, for the newest, after the channels are in', async () => {
		const t = await begin('listChannels');
		t.level('all');
		for (let i = 1; i <= 5; i++) t.say(`zzzz-${i}`, `number ${i}`);
		t.say('zzzz-5', 'number 5');
		expect(t.shown).toEqual([]);
		await t.open();
		expect(t.shown).toHaveLength(1);
		expect(t.shown[0].body).toContain('number 5');
	});

	it('follows the mute of the community', async () => {
		const t = await begin('listChannels');
		t.level('all');
		t.app.prefs.notif.apply({ scope: 'community', id: t.c.id, setting: { level: null, mutedUntil: Date.now() + 60_000 } });
		t.say('zzzz-1', 'hi');
		await t.open();
		expect(t.shown).toEqual([]);
	});

	it('leaves out what was read or deleted meanwhile', async () => {
		const t = await begin('listChannels');
		t.level('all');
		t.say('zzzz-1', 'read elsewhere');
		t.say('zzzz-2', 'taken back');
		t.backend['emit']({ type: 'read.updated', conversationId: t.channel, lastReadId: 'zzzz-1', mentions: 0 });
		t.backend['emit']({ type: 'message.deleted', conversationId: t.channel, messageId: 'zzzz-2' });
		await t.open();
		expect(t.shown).toEqual([]);
	});

	it('notifies once for a message that could be read only later, with what it says', async () => {
		const t = await begin('listMembers');
		t.level('all');
		t.say('zzzz-1', '');
		const message = { id: 'zzzz-1', conversationId: t.channel, authorId: 'u-bo', content: '<@u-me> secret', createdAt: Date.now(), attachments: [] } as never;
		t.backend['emit']({ type: 'message.created', message, late: true });
		expect(t.shown).toEqual([]);
		await t.open();
		expect(t.shown).toHaveLength(1);
		expect(t.shown[0].body).toContain('secret');
	});

	it('says nothing when the community does not load', async () => {
		const t = await begin('listMembers');
		t.level('all');
		t.say('zzzz-1', 'hi');
		t.gate.fail();
		await tick();
		expect(t.app.arriving(t.c.id)).toBe(false);
		expect(t.shown).toEqual([]);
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

	it('the frame does not wait for the other sign-ins', async () => {
		const { backend, app } = fresh();
		const signIns = hold(backend, 'waitingSignIns');
		const started = app.init();
		await tick();
		expect(app.ready).toBe(true);
		signIns.open();
		await started;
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
