// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Leaving, blocking and being removed, in the app state.
import type { PushChoice } from '../logic/push-content';
import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	return { app, backend, c: app.communities[0] };
}

describe('the ways out in the app', () => {
	it('leaving the shown community goes home without a notice', async () => {
		const { app, backend, c } = await start();
		const left = vi.spyOn(backend, 'leaveCommunity');
		app.shownCommunity = c.id;
		await app.leaveCommunity(c.id);
		expect(left).toHaveBeenCalledWith(c.id);
		expect(app.communities.some((x) => x.id === c.id)).toBe(false);
		expect(app.goHome).toBe(1);
		expect(app.error).toBeNull();
	});

	it('a kick from the shown community goes home and says so', async () => {
		const { app, c } = await start();
		app.shownCommunity = c.id;
		app.handleEvent({ type: 'community.removed', communityId: c.id, reason: 'kicked' });
		expect(app.error).toBe(`You were removed from ${c.name}`);
		expect(app.goHome).toBe(1);
	});

	it('a ban says banned', async () => {
		const { app, c } = await start();
		app.shownCommunity = c.id;
		app.handleEvent({ type: 'community.removed', communityId: c.id, reason: 'banned' });
		expect(app.error).toBe(`You were banned from ${c.name}`);
	});

	it('having left on another device says nothing', async () => {
		const { app, c } = await start();
		app.shownCommunity = c.id;
		app.handleEvent({ type: 'community.removed', communityId: c.id, reason: 'left' });
		expect(app.error).toBeNull();
		expect(app.goHome).toBe(1);
	});

	it('a community that is not on the screen is only taken off the list', async () => {
		const { app, c } = await start();
		app.handleEvent({ type: 'community.removed', communityId: c.id, reason: 'kicked' });
		expect(app.goHome).toBe(0);
		expect(app.error).toBeNull();
	});

	it('blocking asks first, then lists the person until unblocked', async () => {
		const { app, backend } = await start();
		const block = vi.spyOn(backend, 'block');
		app.askBlock('u-cy');
		expect(app.blockAsk).toBe('u-cy');
		expect(block).not.toHaveBeenCalled();
		await app.block('u-cy');
		expect(app.blockAsk).toBeNull();
		expect(app.isBlocked('u-cy')).toBe(true);
		await app.loadBlocks();
		expect(app.blocked).toEqual(['u-cy']);
		await app.unblock('u-cy');
		expect(app.isBlocked('u-cy')).toBe(false);
	});

	it('a block that fails says why and changes nothing', async () => {
		const { app, backend } = await start();
		vi.spyOn(backend, 'block').mockRejectedValueOnce(new Error('The server did not answer.'));
		await app.block('u-cy');
		expect(app.error).toBe('The server did not answer.');
		expect(app.isBlocked('u-cy')).toBe(false);
	});

	it('does not know the risk of logging out when the server does not answer', async () => {
		const { app, backend } = await start();
		vi.spyOn(backend, 'otherApprovedDevices').mockRejectedValue(new Error('no'));
		vi.spyOn(backend, 'backupStatus').mockRejectedValue(new Error('no'));
		expect(await app.logoutRisk()).toBe('unknown');
	});
});

describe('the list of blocks and lost communities', () => {
	it('is read again after blocking the sender of a request', async () => {
		const { app, backend } = await start();
		vi.spyOn(backend, 'listBlocks').mockResolvedValue(['u-cy']);
		await app.prefs.blockRequest('r1', false);
		await vi.waitFor(() => expect(app.isBlocked('u-cy')).toBe(true));
	});

	it('is tried again when reading it failed', async () => {
		const { app, backend } = await start();
		vi.useFakeTimers();
		try {
			vi.spyOn(backend, 'listBlocks').mockRejectedValueOnce(new Error('500')).mockResolvedValue(['u-cy']);
			await app.loadBlocks();
			await vi.advanceTimersByTimeAsync(60_000);
			expect(app.blocked).toEqual(['u-cy']);
		} finally {
			vi.useRealTimers();
		}
	});

	it('is asked again when the answer was overtaken by a block', async () => {
		const { app, backend } = await start();
		let answer!: (list: string[]) => void;
		vi.spyOn(backend, 'listBlocks')
			.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
			.mockResolvedValue(['u-old', 'u-cy']);
		const read = app.loadBlocks();
		await app.block('u-cy');
		answer(['u-old']);
		await read;
		expect(app.blocked).toEqual(['u-old', 'u-cy']);
	});

	it('says so and goes home when the community on screen is gone after a break', async () => {
		const { app, backend, c } = await start();
		app.shownCommunity = c.id;
		const rest = app.communities.filter((x) => x.id !== c.id);
		vi.spyOn(backend, 'listCommunities').mockResolvedValue(rest);
		app.handleEvent({ type: 'connection', connected: false });
		app.handleEvent({ type: 'connection', connected: true, resumed: false });
		await vi.waitFor(() => expect(app.goHome).toBe(1));
		expect(app.error).toBe(`You are no longer in ${c.name}`);
		expect(app.communities.some((x) => x.id === c.id)).toBe(false);
	});
});

describe('what a block hides in the app', () => {
	const incoming = (conversationId: string, authorId: string, content = 'hi') => ({
		type: 'message.created' as const,
		message: { id: `z-${conversationId}-${authorId}`, conversationId, authorId, content, createdAt: Date.now(), reactions: [], attachments: [], delivery: 'sent' as const }
	});

	it('takes the two-person conversation off the list and its badge, and back', async () => {
		const { app } = await start();
		app.handleEvent(incoming('dm-ada', 'u-ada'));
		const before = app.dmUnread().unread;
		expect(before).toBeGreaterThan(0);
		await app.block('u-ada');
		expect(app.listedDms.map((d) => d.id)).not.toContain('dm-ada');
		expect(app.dmHidden('dm-ada')).toBe(true);
		expect(app.dmUnread().unread).toBeLessThan(before);
		expect(app.nav.search('').some((h) => h.target.channel === 'dm-ada')).toBe(false);
		await app.unblock('u-ada');
		expect(app.listedDms.map((d) => d.id)).toContain('dm-ada');
	});

	it('gives a blocked person no unread mark, mention number, notification or typing', async () => {
		const { app } = await start();
		await app.block('u-cy');
		const ch = app.structure[app.communities[0].id].channels[1].id;
		const notify = vi.fn();
		vi.stubGlobal('Notification', Object.assign(notify, { permission: 'granted' }));
		app.prefs.permission = 'granted';
		app.prefs.notif.apply({ scope: 'channel', id: ch, setting: { level: 'all', mutedUntil: null } });
		const before = app.unreadFor(ch);
		app.handleEvent(incoming(ch, 'u-cy', '@everyone <@u-me>'));
		expect(app.unreadFor(ch)).toEqual(before);
		expect(notify).not.toHaveBeenCalled();
		app.handleEvent({ type: 'typing', conversationId: ch, userId: 'u-cy' });
		expect(app.typingNames(ch)).toBe('');
		app.handleEvent(incoming(ch, 'u-bo'));
		expect(app.unreadFor(ch).unread).toBe(before.unread + 1);
		expect(notify).toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	it('says in its notifications what the device chose', async () => {
		const { app } = await start();
		const ch = app.structure[app.communities[0].id].channels[1].id;
		const notify = vi.fn();
		vi.stubGlobal('Notification', Object.assign(notify, { permission: 'granted' }));
		app.prefs.permission = 'granted';
		app.prefs.notif.apply({ scope: 'channel', id: ch, setting: { level: 'all', mutedUntil: null } });
		const said = (choice: PushChoice) => {
			app.prefs.pushChoice = choice;
			app.handleEvent(incoming(ch, 'u-bo'));
			const [title, { body }] = notify.mock.lastCall!;
			return { title, body };
		};
		const all = said('message');
		const name = all.body.split(':')[0];
		expect(all.body.length).toBeGreaterThan(name.length + 2);
		expect(said('name')).toEqual({ title: name, body: 'New message' });
		expect(said('nothing')).toEqual({ title: 'New message', body: 'Open Harmony to read it.' });
		vi.unstubAllGlobals();
	});

	it('reads the list at the start and again after a reconnect', async () => {
		const backend = new MockBackend({ latencyMs: 0, simulate: false });
		await backend.block('u-ada');
		const app = new AppState(backend);
		await app.init();
		expect(app.blocked).toEqual(['u-ada']);
		await backend.block('u-bo');
		app.handleEvent({ type: 'connection', connected: false });
		app.handleEvent({ type: 'connection', connected: true, resumed: true });
		await vi.waitFor(() => expect(app.blocked).toEqual(['u-ada', 'u-bo']));
	});

	it('keeps a block made while the list is being read', async () => {
		const { app, backend } = await start();
		let answer!: (v: string[]) => void;
		vi.spyOn(backend, 'listBlocks').mockReturnValueOnce(new Promise((done) => (answer = done)));
		const reading = app.loadBlocks();
		await app.block('u-cy');
		answer([]);
		await reading;
		expect(app.blocked).toEqual(['u-cy']);
	});

	it('leaves a thread without a dot when a blocked person replies', async () => {
		const { app } = await start();
		const channel = app.structure[app.communities[0].id].channels[1].id;
		await app.open(channel);
		const origin = app.conversation(channel).messages[0];
		app.askBlock('u-cy');
		await app.block('u-cy');
		app.threads.askStart(channel, origin.id);
		app.threads.starting!.name = 'T';
		const t = (await app.threads.start())!;
		const reply = incoming(t.id, 'u-cy');
		app.handleEvent({ ...reply, message: { ...reply.message, inThread: true } });
		expect(app.threads.list.unreadIn(channel)).toBe(0);
	});
});

describe('blocking from a place where a persona is presented', () => {
	it('asks about the persona, not the account', async () => {
		const backend = new MockBackend({ latencyMs: 0, simulate: false });
		const app = new AppState(backend);
		await app.init();
		const cid = app.communities[0].id;
		const other = app.roster[cid].members.find((m) => m.userId !== app.meId)!;
		other.persona = { pid: 'owl', displayName: 'Night Owl' };
		app.askBlock(other.userId, cid);
		expect(app.blockName()).toBe('Night Owl');
		app.askBlock(other.userId);
		expect(app.blockName()).toBe(app.userName(other.userId));
	});
});
