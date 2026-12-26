// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The review of the everyday faults: a server that does not answer (P1, P6), a refresh that
// meets events or fails (P2, P3), signing in again (P4), the rail (P5), parts that fail (P7).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import type { Message, MessagePage } from '../backend/types';
import { AppState } from './app.svelte';

const tick = () => new Promise((r) => setTimeout(r, 10));
const B = 'b.test';

/** An account with a community on the home server and one (`far`) on server b, in a folder. */
async function twoServers(opts: { down?: boolean } = {}) {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const [home] = await backend.listCommunities();
	const far = await backend.createCommunity('Far');
	backend['communities'].get(far.id)!.community.host = B;
	await backend.saveRail([{ folder: { id: 'F1', name: 'Friends', communities: [far.id], color: null } }, { community: home.id }]);
	const list = backend.listCommunities.bind(backend);
	const unreachable = () => {
		backend.listCommunities = async () => (await list()).filter((c) => c.id !== far.id);
		backend.unavailableHosts = async () => [{ host: B, communityIds: [far.id] }];
	};
	const reachable = () => {
		backend.listCommunities = list;
		backend.unavailableHosts = async () => [];
	};
	if (opts.down) unreachable();
	const app = new AppState(backend);
	await app.init();
	const farChannel = backend['communities'].get(far.id)!.channels[0].id;
	const homeChannel = app.structure[home.id].channels[0].id;
	return { app, backend, home, far, farChannel, homeChannel, unreachable, reachable };
}

const link = (app: AppState, connected: boolean, host?: string, resumed = false) =>
	app.handleEvent({ type: 'connection', connected, resumed, ...(host ? { host, home: false } : { home: true }) });

async function reconnect(app: AppState, host?: string) {
	link(app, false, host);
	link(app, true, host);
	await tick();
}

const folder = (app: AppState) => app.prefs.rail.folder('F1')?.communities;
const texts = (app: AppState, id: string) => app.conversation(id).messages.map((m) => m.content);

afterEach(() => vi.useRealTimers());

describe('P1: a server that does not answer while the app runs', () => {
	it('keeps its community, its folder and the open conversation, and it comes back', async () => {
		const { app, backend, far, farChannel, unreachable, reachable } = await twoServers();
		await app.open(farChannel);
		await app.send(farChannel, 'still readable');
		unreachable();
		link(app, false, B);
		expect(app.connected).not.toBe(false);
		await reconnect(app);
		expect(app.communities.map((c) => c.id)).toContain(far.id);
		expect(app.structure[far.id]).toBeDefined();
		expect(folder(app)).toEqual([far.id]);
		expect(app.unavailable(far.id)).toBe(B);
		expect(texts(app, farChannel)).toContain('still readable');

		reachable();
		const get = vi.spyOn(backend, 'getMessages');
		link(app, true, B);
		await tick();
		expect(app.unavailable(far.id)).toBeUndefined();
		expect(get.mock.calls.map((c) => c[0])).toEqual([farChannel]);
	});

	it('a break of one server lists again only what belongs to it', async () => {
		const { app, backend, farChannel, homeChannel } = await twoServers();
		await app.open(farChannel);
		app.watch(homeChannel);
		await tick();
		const get = vi.spyOn(backend, 'getMessages');
		const members = vi.spyOn(backend, 'listMembers');
		await reconnect(app, B);
		expect(get.mock.calls.map((c) => c[0])).toEqual([farChannel]);
		expect(members.mock.calls).toHaveLength(1);
		get.mockClear();
		await reconnect(app);
		expect(get.mock.calls.map((c) => c[0])).toEqual([homeChannel]);
	});
});

describe('P6: a server that is down at the start', () => {
	it('leaves its community in the rail in its folder and brings it back', async () => {
		const { app, far, reachable } = await twoServers({ down: true });
		expect(app.communities.find((c) => c.id === far.id)?.name).toContain(B);
		expect(folder(app)).toEqual([far.id]);
		expect(app.unavailable(far.id)).toBe(B);
		reachable();
		app.handleEvent({ type: 'host.available', host: B });
		await tick();
		expect(app.communities.find((c) => c.id === far.id)?.name).toBe('Far');
		expect(app.structure[far.id].channels.length).toBeGreaterThan(0);
		expect(folder(app)).toEqual([far.id]);
		expect(app.unavailable(far.id)).toBeUndefined();
	});
});

/** A conversation whose refresh waits until `answer` is called. `now`: how the server has the
 * messages by then. */
async function heldRefresh(now: (m: Message) => Message = (m) => m) {
	const env = await twoServers();
	const { app, backend, homeChannel } = env;
	await app.open(homeChannel);
	await app.send(homeChannel, 'one');
	await app.send(homeChannel, 'two');
	const list = backend.getMessages.bind(backend);
	const real: typeof list = async (id, o) => {
		const p = await list(id, o);
		return { ...p, messages: p.messages.map(now) };
	};
	let answer!: () => void;
	let page!: Promise<MessagePage>;
	const get = vi.spyOn(backend, 'getMessages').mockImplementation(real).mockImplementationOnce((id, o) => {
		// The page as it is now, delivered later.
		page = real(id, o).then((p) => structuredClone(p));
		return new Promise((done) => (answer = () => done(page)));
	});
	await reconnect(app);
	const [one, two] = app.conversation(homeChannel).messages.slice(-2);
	return { ...env, get, answer: () => answer(), one, two };
}

describe('P2: what arrives while a conversation is listed again', () => {
	it('wins over the older page', async () => {
		const { app, homeChannel, answer, one, two } = await heldRefresh();
		app.handleEvent({ type: 'message.created', message: { ...one, content: 'readable now' } });
		app.handleEvent({ type: 'message.deleted', conversationId: homeChannel, messageId: two.id });
		answer();
		await tick();
		expect(texts(app, homeChannel)).toContain('readable now');
		expect(texts(app, homeChannel)).not.toContain('two');
	});

	it('lists once more when it changed a message that was not loaded', async () => {
		const { app, homeChannel, get, answer } = await heldRefresh();
		app.handleEvent({ type: 'message.edited', conversationId: homeChannel, messageId: 'unknown', authorId: 'x', content: 'x' });
		answer();
		await tick();
		expect(get.mock.calls.filter((c) => !c[1].before)).toHaveLength(2);
	});

	const edited = (m: Message) => ({ ...m, content: `${m.content}, edited` });
	const shown = (app: AppState, id: string, m: Message) => app.conversation(id).messages.find((x) => x.id === m.id)!;

	it('keeps no old text because the device of a message was checked', async () => {
		const { app, homeChannel, answer, one } = await heldRefresh(edited);
		app.handleEvent({ type: 'message.checked', conversationId: homeChannel, messageId: one.id, device: 'unapproved' });
		answer();
		await tick();
		expect(shown(app, homeChannel, one).content).toBe('one, edited');
		expect(app.deviceMark(shown(app, homeChannel, one))).toBe('unapproved');
	});

	it('keeps no old text because somebody reacted', async () => {
		const { app, homeChannel, answer, two } = await heldRefresh(edited);
		app.handleEvent({ type: 'reaction.changed', conversationId: homeChannel, messageId: two.id, tag: 't', emoji: '🎉', userId: 'other', added: true, count: 1 });
		answer();
		await tick();
		expect(shown(app, homeChannel, two).content).toBe('two, edited');
		expect(shown(app, homeChannel, two).reactions?.map((r) => r.emoji)).toEqual(['🎉']);
	});

	it('keeps no old text because a message could be read late', async () => {
		const { app, homeChannel, answer, one, two } = await heldRefresh((m) => ({ ...edited(m), editedAt: 1 }));
		app.handleEvent({ type: 'message.created', message: { ...one }, late: true });
		// An edit seen here is newer than the page.
		app.handleEvent({ type: 'message.edited', conversationId: homeChannel, messageId: two.id, authorId: two.authorId, content: 'newest' });
		answer();
		await tick();
		expect(shown(app, homeChannel, one).content).toBe('one, edited');
		expect(shown(app, homeChannel, two).content).toBe('newest');
	});

	it('does not undo a jump made meanwhile', async () => {
		const { app, backend, homeChannel, answer, one } = await heldRefresh();
		vi.spyOn(backend, 'getMessages').mockResolvedValueOnce({ messages: [{ ...one, id: 'old', content: 'found' }], hasMore: false, hasMoreAfter: true });
		await app.jumpTo(homeChannel, 'old');
		answer();
		await tick();
		expect(texts(app, homeChannel)).toEqual(['found']);
	});
});

describe('P3: a refresh that does not work', () => {
	it('is repeated until it worked, and nothing is marked read before', async () => {
		const { app, backend, homeChannel } = await twoServers();
		await app.open(homeChannel);
		vi.useFakeTimers();
		const real = backend.getMessages.bind(backend);
		const get = vi.spyOn(backend, 'getMessages').mockRejectedValueOnce(new Error('timed out')).mockRejectedValueOnce(new Error('timed out'));
		const read = vi.spyOn(backend, 'markRead');
		link(app, false);
		link(app, true);
		await vi.advanceTimersByTimeAsync(100);
		app.markConversationRead(homeChannel);
		expect(read).not.toHaveBeenCalled();
		expect(app.error).toContain('timed out');
		get.mockImplementation(real);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(get).toHaveBeenCalledTimes(3);
		expect(app.error).toBeNull();
	});

	it('is done after older messages finished loading', async () => {
		const { app, backend, homeChannel } = await twoServers();
		await app.open(homeChannel);
		app.conversation(homeChannel).hasMore = true;
		let done!: (p: MessagePage) => void;
		const get = vi.spyOn(backend, 'getMessages').mockImplementationOnce(() => new Promise((r) => (done = r)));
		const older = app.loadOlder(homeChannel);
		await reconnect(app);
		expect(get).toHaveBeenCalledTimes(1);
		done({ messages: [], hasMore: false });
		await older;
		await tick();
		expect(get).toHaveBeenCalledTimes(2);
	});
});

describe('P4: signing in again', () => {
	it('with another device takes the banner away', async () => {
		const { app } = await twoServers();
		app.handleEvent({ type: 'session.ended', message: 'It expired.' });
		await app.completeSignIn();
		expect(app.sessionEnded).toBeNull();
	});
});

describe('P9: before signing in again', () => {
	it('offers what was not sent', async () => {
		const { app, backend, homeChannel } = await twoServers();
		vi.spyOn(backend, 'sendMessage').mockRejectedValueOnce(new Error('expired'));
		await app.send(homeChannel, 'not sent yet');
		expect(app.unsent()).toEqual(['not sent yet']);
	});
});

describe('P5: the rail after a break', () => {
	it('is loaded again', async () => {
		const { app, backend, home, far } = await twoServers();
		await backend.saveRail([{ folder: { id: 'F2', name: 'New', communities: [home.id, far.id], color: null } }]);
		await reconnect(app);
		expect(app.prefs.rail.folder('F2')?.communities).toEqual([home.id, far.id]);
	});

	it('is kept and not saved when it could not be loaded', async () => {
		const { app, backend, far, home } = await twoServers();
		vi.useFakeTimers();
		const real = backend.loadRail.bind(backend);
		const load = vi.spyOn(backend, 'loadRail').mockRejectedValue(new Error('timed out'));
		const save = vi.spyOn(backend, 'saveRail');
		link(app, false);
		link(app, true);
		await vi.advanceTimersByTimeAsync(100);
		expect(folder(app)).toEqual([far.id]);
		await app.prefs.dropOnRail({ community: home.id }, { end: true });
		await app.prefs.railAction({ newFolder: home.id });
		expect(save).not.toHaveBeenCalled();
		load.mockImplementation(real);
		await vi.advanceTimersByTimeAsync(120_000);
		await app.prefs.railAction({ newFolder: home.id });
		expect(save).toHaveBeenCalled();
	});

	it('does not go back to an older arrangement over a change made here', async () => {
		const { app, backend, home } = await twoServers();
		vi.useFakeTimers();
		const save = vi.spyOn(backend, 'saveRail');
		// The answer to an earlier change comes, and the user goes on before it is shown.
		app.prefs.railChanged(await backend.loadRail(), {});
		await app.prefs.railAction({ newFolder: home.id });
		await vi.advanceTimersByTimeAsync(300);
		const made = app.prefs.rail.layout().find((e) => 'folder' in e && e.folder.communities.includes(home.id));
		expect(made).toBeDefined();
		if (!made || !('folder' in made)) return;
		await app.prefs.railAction({ rename: made.folder.id });
		app.prefs.folderName!.name = 'Games';
		await app.prefs.saveFolderName();
		expect(JSON.stringify(save.mock.lastCall)).toContain('Games');
	});
});

describe('P7: one part of a community fails', () => {
	it('keeps the others, and is tried again by itself', async () => {
		const { app, backend, home } = await twoServers();
		const members = app.roster[home.id].members.length;
		vi.useFakeTimers();
		const real = backend.listMembers.bind(backend);
		const list = vi.spyOn(backend, 'listMembers').mockRejectedValue(new Error('busy'));
		const channels = vi.spyOn(backend, 'listChannels');
		app.handleEvent({ type: 'community.changed', communityId: home.id });
		await vi.advanceTimersByTimeAsync(100);
		expect(app.roster[home.id].members).toHaveLength(members);
		expect(app.loadFailed[home.id]).toBeTruthy();
		list.mockImplementation(real);
		channels.mockClear();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(app.loadFailed[home.id]).toBeUndefined();
		expect(channels).not.toHaveBeenCalled();
		expect(app.error).toBeNull();
	});
});

describe('P10, P12: what is kept for a retry', () => {
	const file = () => new File(['x'], 'a.txt', { type: 'text/plain' });
	const gone = () => Object.assign(new Error('Every attachment must be an uploaded, unattached blob of yours in this channel.'), { name: 'ValidationFailed', status: 400 });

	it('uploads again when the server no longer has the upload', async () => {
		const { app, backend, homeChannel } = await twoServers();
		const upload = vi.spyOn(backend, 'uploadAttachment');
		vi.spyOn(backend, 'sendMessage').mockRejectedValueOnce(gone());
		await app.send(homeChannel, 'late', [file()]);
		expect(app.error).toMatch(/upload/i);
		const failed = app.conversation(homeChannel).messages.at(-1)!;
		await app.retry(homeChannel, failed.nonce!);
		expect(upload).toHaveBeenCalledTimes(2);
		expect(app.conversation(homeChannel).messages.at(-1)!.delivery).not.toBe('failed');
	});

	it('drops the files once the message is seen to have arrived', async () => {
		const { app, backend, homeChannel } = await twoServers();
		const real = backend.sendMessage.bind(backend);
		vi.spyOn(backend, 'sendMessage').mockImplementationOnce(async (id, m) => {
			await real(id, m);
			throw new Error('answer lost');
		});
		await app.send(homeChannel, 'arrived', [file()]);
		expect(app['outbox'].size).toBe(0);
		expect(texts(app, homeChannel).filter((t) => t === 'arrived')).toHaveLength(1);
	});
});

describe('P14: a channel deleted during the break', () => {
	it('is dropped without an error', async () => {
		const { app, backend, home } = await twoServers();
		const extra = await backend.createChannel(home.id, 'going', null);
		await app.loadCommunity(home.id);
		await app.open(extra.id);
		const listeners = backend['listeners'];
		backend['listeners'] = new Set();
		await backend.deleteChannel(extra.id);
		backend['listeners'] = listeners;
		await reconnect(app);
		await tick();
		expect(app.error).toBeNull();
		expect(app.conversations[extra.id]).toBeUndefined();
	});
});

describe('threads after a break', () => {
	it('are listed again for the channels that were looked at', async () => {
		const { app, backend, homeChannel } = await twoServers();
		await app.threads.load(homeChannel);
		const list = vi.spyOn(backend, 'threads');
		await reconnect(app);
		expect(list.mock.calls.map((c) => c[0])).toContain(homeChannel);
	});
});

describe('the second review', () => {
	it('T2: a server that keeps coming and going is listed at most once in ten seconds', async () => {
		const { app, backend } = await twoServers();
		vi.useFakeTimers();
		const list = vi.spyOn(backend, 'listCommunities');
		for (let i = 0; i < 5; i++) {
			app.handleEvent({ type: 'host.unavailable', host: B, communityIds: [] });
			app.handleEvent({ type: 'host.available', host: B });
			await vi.advanceTimersByTimeAsync(1000);
		}
		expect(list).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(list).toHaveBeenCalledTimes(2);
	});

	it('T5: a list that could not be read at the start is asked again, and the rail is not saved before', async () => {
		const backend = new MockBackend({ latencyMs: 0, simulate: false });
		const list = backend.listCommunities.bind(backend);
		backend.listCommunities = async () => {
			throw new Error('Internal (500): no space list');
		};
		const save = vi.spyOn(backend, 'saveRail');
		vi.useFakeTimers();
		const app = new AppState(backend);
		const started = app.init();
		await vi.advanceTimersByTimeAsync(100);
		await started;
		app.prefs.syncRail();
		expect(save).not.toHaveBeenCalled();
		expect(app.error).toContain('no space list');
		backend.listCommunities = list;
		await vi.advanceTimersByTimeAsync(2000);
		expect(app.communities.length).toBeGreaterThan(0);
	});

	it('T7: what is gone is not tried for ever', async () => {
		const { app, backend, home } = await twoServers();
		vi.useFakeTimers();
		const members = vi.spyOn(backend, 'listMembers').mockRejectedValue(Object.assign(new Error('No such community.'), { status: 404 }));
		await app.loadCommunity(home.id, ['members']);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(members).toHaveBeenCalledTimes(1);
		members.mockRejectedValue(new Error('Internal (500): later'));
		await app.loadCommunity(home.id, ['members']);
		app.handleEvent({ type: 'community.removed', communityId: home.id, reason: 'left' });
		members.mockClear();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(members).not.toHaveBeenCalled();
	});

	it('T7: a new failure is tried again soon, however long another has failed', async () => {
		const { app, backend, home, farChannel } = await twoServers();
		await app.open(farChannel);
		app.watch(farChannel);
		vi.useFakeTimers();
		vi.spyOn(backend, 'listCommands').mockRejectedValue(new Error('Internal (500): x'));
		await app.loadCommunity(home.id, ['commands']);
		await vi.advanceTimersByTimeAsync(130_000);
		const load = vi.spyOn(app.threads, 'load').mockResolvedValueOnce(false).mockResolvedValue(true);
		await app['reloadThreads'](farChannel);
		await vi.advanceTimersByTimeAsync(2000);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('T9: a message decrypted while a view jumped back is listed again is listed once more', async () => {
		const { app, backend, homeChannel } = await twoServers();
		await app.send(homeChannel, 'first');
		await app.open(homeChannel);
		app.watch(homeChannel);
		const conv = app.conversation(homeChannel);
		const first = conv.messages.at(-1)!;
		// As after a jump: the page is not at the end, and the message is not in it yet.
		conv.messages = conv.messages.filter((m) => m.id !== first.id);
		conv.hasNewer = true;
		const real = backend.getMessages.bind(backend);
		const get = vi.spyOn(backend, 'getMessages').mockImplementationOnce(async () => {
			const page = await real(homeChannel, { limit: 50 });
			app.handleEvent({ type: 'message.created', message: { ...first, content: 'decrypted' } });
			return { ...page, messages: page.messages.map((m) => (m.id === first.id ? { ...m, content: 'waiting for keys' } : m)) };
		});
		await reconnect(app);
		await tick();
		expect(get.mock.calls.length).toBeGreaterThan(1);
		expect(texts(app, homeChannel)).not.toContain('waiting for keys');
	});

	const file = () => new File(['x'], 'a.txt', { type: 'text/plain' });
	const gone = () => Object.assign(new Error('Every attachment must be an uploaded, unattached blob of yours in this channel.'), { name: 'ValidationFailed', status: 400 });

	it('T11: keeps the uploads when it cannot look whether the message arrived', async () => {
		const { app, backend, homeChannel } = await twoServers();
		const upload = vi.spyOn(backend, 'uploadAttachment');
		vi.spyOn(backend, 'sendMessage').mockRejectedValueOnce(gone());
		vi.spyOn(backend, 'getMessages').mockRejectedValueOnce(new Error('offline'));
		await app.send(homeChannel, 'maybe', [file()]);
		const failed = app.conversation(homeChannel).messages.find((m) => m.content === 'maybe')!;
		await app.retry(homeChannel, failed.nonce!);
		expect(upload).toHaveBeenCalledTimes(1);
	});

	it('T11: finds a message that is no longer on the newest page', async () => {
		const { app, backend, homeChannel } = await twoServers();
		const real = backend.sendMessage.bind(backend);
		const send = vi.spyOn(backend, 'sendMessage').mockImplementationOnce(async (id, m) => {
			await real(id, m);
			for (let i = 0; i < 60; i++) await real(id, { content: `after ${i}`, attachments: [], mentions: m.mentions, nonce: `n${i}` });
			// The events of these did not arrive.
			throw gone();
		});
		const listeners = backend['listeners'];
		backend['listeners'] = new Set();
		await app.send(homeChannel, 'long ago', [file()]);
		backend['listeners'] = listeners;
		expect(send).toHaveBeenCalledTimes(1);
		expect(app['outbox'].size).toBe(0);
		expect(app.conversation(homeChannel).messages.find((m) => m.content === 'long ago')?.delivery).toBe('sent');
	});
});

describe('left over from G1', () => {
	it('a conversation that could not be loaded is loaded when its server answers', async () => {
		const { app, backend, far, farChannel } = await twoServers();
		const get = backend.getMessages.bind(backend);
		backend.getMessages = async () => Promise.reject(new Error('down'));
		app.handleEvent({ type: 'host.unavailable', host: B, communityIds: [far.id] });
		await app.open(farChannel);
		expect(app.conversation(farChannel).loaded).toBe(false);
		expect(app.error).toContain('down');
		backend.getMessages = get;
		app.handleEvent({ type: 'host.available', host: B });
		await tick();
		expect(app.conversation(farChannel).loaded).toBe(true);
		expect(app.error).toBeNull();
	});

	it('a conversation stays listed by the server that keeps it, not by where its people are', async () => {
		const { app, backend } = await twoServers();
		const list = backend.listDirectConversations.bind(backend);
		const dms = await list();
		const [dm] = dms.conversations;
		backend.listDirectConversations = async () => ({ ...dms, conversations: [{ ...dm, host: B }] });
		app.handleEvent({ type: 'host.available', host: '' });
		await tick();
		app.handleEvent({ type: 'host.unavailable', host: B, communityIds: [] });
		backend.listDirectConversations = async () => ({ ...dms, conversations: [] });
		await reconnect(app);
		expect(app.dms.map((d) => d.id)).toContain(dm.id);
	});
});
