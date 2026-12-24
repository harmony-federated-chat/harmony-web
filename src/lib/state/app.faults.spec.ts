// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Everyday faults of the general review: downloads (K1), reconnecting (K2), the end of a
// session (K3), retrying (K8), a start with a failing community (K10).

import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState, PAGE_SIZE } from './app.svelte';

const tick = () => new Promise((r) => setTimeout(r, 10));

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	const [channel, other] = app.structure[c.id].channels.map((ch) => ch.id);
	await app.open(channel);
	return { app, backend, c, channel, other };
}

/** What happens while this client is away: no events for it. */
async function away<T>(backend: MockBackend, run: () => T | Promise<T>): Promise<T> {
	const listeners = backend['listeners'];
	backend['listeners'] = new Set();
	try {
		return await run();
	} finally {
		backend['listeners'] = listeners;
	}
}

/** A message of someone else that this client is not told of. */
function miss(backend: MockBackend, channel: string, text: string) {
	const author = [...backend['users'].keys()].find((id) => id !== 'u-me')!;
	return away(backend, () => backend['append'](channel, author, text, {}));
}

async function reconnect(app: AppState, resumed = false) {
	app.handleEvent({ type: 'connection', connected: false });
	app.handleEvent({ type: 'connection', connected: true, resumed });
	await tick();
}

const texts = (app: AppState, id: string) => app.conversation(id).messages.map((m) => m.content);

describe('K1: a download names the conversation of the message', () => {
	it('for previews and for saving', async () => {
		const { app, backend, channel } = await start();
		const spy = vi.spyOn(backend, 'downloadAttachment');
		app.showImage(channel, { id: 'x1', name: 'a.png', size: 10, mime: 'image/png' });
		await tick();
		expect(spy.mock.calls.at(-1)![0]).toBe(channel);
		vi.stubGlobal('document', { createElement: () => ({ click: () => {} }) });
		await app.saveFile(channel, { id: 'x2', name: 'a.txt', size: 1, mime: 'text/plain' });
		vi.unstubAllGlobals();
		expect(spy.mock.calls.at(-1)![0]).toBe(channel);
	});
});

describe('K2: after a connection that was not resumed', () => {
	it('shows missed messages, edits and deletes in the open conversation and keeps unsent ones', async () => {
		const { app, backend, channel } = await start();
		await app.send(channel, 'to edit');
		await app.send(channel, 'to delete');
		const [edit, gone] = app.conversation(channel).messages.slice(-2);
		vi.spyOn(backend, 'sendMessage').mockRejectedValueOnce(new Error('offline'));
		await app.send(channel, 'never sent');
		await away(backend, async () => {
			await backend.editMessage(channel, edit.id, 'edited meanwhile');
			await backend.deleteMessage(channel, gone.id);
		});
		await miss(backend, channel, 'missed');
		await reconnect(app);
		expect(texts(app, channel)).toContain('missed');
		expect(texts(app, channel)).toContain('edited meanwhile');
		expect(texts(app, channel)).not.toContain('to delete');
		expect(app.conversation(channel).messages.find((m) => m.content === 'never sent')?.delivery).toBe('failed');
	});

	it('leaves the history alone when the connection was resumed', async () => {
		const { app, backend } = await start();
		const spy = vi.spyOn(backend, 'getMessages');
		await reconnect(app, true);
		expect(spy).not.toHaveBeenCalled();
	});

	it('never hides a hole: more than a page missed starts from the newest page', async () => {
		const { app, backend, channel } = await start();
		const read = vi.spyOn(backend, 'markRead');
		for (let i = 0; i < PAGE_SIZE + 5; i++) await miss(backend, channel, `missed ${i}`);
		await reconnect(app);
		const shown = texts(app, channel);
		expect(shown).toHaveLength(PAGE_SIZE);
		expect(shown[0]).toBe('missed 5');
		expect(app.conversation(channel).hasMore).toBe(true);
		expect(read).not.toHaveBeenCalled();
		await app.loadOlder(channel);
		expect(texts(app, channel)).toContain('missed 0');
	});

	it('reloads another loaded conversation when it is opened, and counts what was missed as unread', async () => {
		const { app, backend, channel, other } = await start();
		await app.open(other);
		await app.open(channel);
		const read = vi.spyOn(backend, 'markRead');
		const get = vi.spyOn(backend, 'getMessages');
		await miss(backend, other, 'missed elsewhere');
		await reconnect(app);
		expect(get.mock.calls.map((c) => c[0])).not.toContain(other);
		expect(app.unreadFor(other).unread).toBeGreaterThan(0);
		expect(read.mock.calls.map((c) => c[0])).not.toContain(other);
		await app.open(other);
		expect(texts(app, other)).toContain('missed elsewhere');
	});

	it('reloads communities and channels, and forgets who was online', async () => {
		const { app, backend, c } = await start();
		await away(backend, async () => {
			await backend.createCommunity('Made meanwhile');
			await backend.createChannel(c.id, 'fresh', null);
		});
		const someone = Object.values(app.users).find((u) => u.id !== app.meId)!;
		app.handleEvent({ type: 'presence', userId: someone.id, presence: 'dnd' });
		await reconnect(app);
		expect(app.communities.map((x) => x.name)).toContain('Made meanwhile');
		expect(app.structure[c.id].channels.map((x) => x.name)).toContain('fresh');
		expect(app.users[someone.id].presence).not.toBe('dnd');
	});
});

describe('K3: the session ends', () => {
	it('says so, from the running client and at the start', async () => {
		const { app } = await start();
		app.handleEvent({ type: 'session.ended', message: 'Sign in again.' });
		expect(app.sessionEnded).toBe('Sign in again.');

		const backend = new MockBackend({ latencyMs: 0, simulate: false });
		backend.getAuthStatus = async () => ({ authenticated: false, ended: 'It expired.' });
		const later = new AppState(backend);
		await later.init();
		expect(later.sessionEnded).toBe('It expired.');
		expect(later.me).toBeNull();
	});
});

describe('K8: a retry sends the attachments too', () => {
	const file = (name: string) => new File(['x'], name, { type: 'text/plain' });

	it('keeps finished uploads and uploads only what is left', async () => {
		const { app, backend, channel } = await start();
		const real = backend.uploadAttachment.bind(backend);
		const upload = vi
			.spyOn(backend, 'uploadAttachment')
			.mockImplementationOnce(real)
			.mockRejectedValueOnce(new Error('dropped'));
		const send = vi.spyOn(backend, 'sendMessage');
		await app.send(channel, 'the contract', [file('a.txt'), file('b.txt')]);
		const failed = app.conversation(channel).messages.at(-1)!;
		expect(failed.delivery).toBe('failed');
		await app.retry(channel, failed.nonce!);
		expect(upload.mock.calls.map((c) => c[1].name)).toEqual(['a.txt', 'b.txt', 'b.txt']);
		expect(send.mock.calls.at(-1)![1].attachments?.map((a) => a.name)).toEqual(['a.txt', 'b.txt']);
		expect(app.conversation(channel).messages.at(-1)!.delivery).not.toBe('failed');
	});

	it('does not send a message whose files are lost without saying so', async () => {
		const { app, backend, channel } = await start();
		const send = vi.spyOn(backend, 'sendMessage').mockRejectedValueOnce(new Error('dropped'));
		await app.send(channel, '', [file('a.txt')]);
		const failed = app.conversation(channel).messages.at(-1)!;
		app['outbox'].clear();
		send.mockClear();
		await app.retry(channel, failed.nonce!);
		expect(send).not.toHaveBeenCalled();
		expect(app.error).toMatch(/attach/i);
	});
});

describe('K10: one community fails at the start', () => {
	it('the rest loads, live messages arrive, and it is tried again at the next connection', async () => {
		const backend = new MockBackend({ latencyMs: 0, simulate: false });
		const [first] = await backend.listCommunities();
		await backend.createCommunity('Second');
		const real = backend.listChannels.bind(backend);
		const list = vi.spyOn(backend, 'listChannels').mockImplementation(async (id) => {
			if (id === first.id) throw new Error('rate limited');
			return real(id);
		});
		const app = new AppState(backend);
		await app.init();
		expect(app.error).toBeNull();
		expect(app.loadFailed[first.id]).toBeTruthy();
		const ok = app.communities.find((c) => c.id !== first.id)!;
		const channel = app.structure[ok.id].channels[0].id;
		await app.open(channel);
		await backend.sendMessage(channel, { content: 'live', nonce: 'n' });
		expect(texts(app, channel)).toContain('live');
		list.mockRestore();
		app.handleEvent({ type: 'connection', connected: true, resumed: true });
		await tick();
		expect(app.structure[first.id]).toBeDefined();
		expect(app.loadFailed[first.id]).toBeUndefined();
	});

	it.each(['retry', 'discardFailed'] as const)('does not give the text back after %s', async (what) => {
		const { app, backend, channel } = await start();
		const send = vi.spyOn(backend, 'sendMessage').mockRejectedValueOnce(Object.assign(new Error('no longer private'), { name: 'ChannelOpened' }));
		await app.send(channel, 'for us only');
		const { nonce } = app.returned!;
		await app[what](channel, nonce);
		expect(app.returned).toBeNull();
		expect(app.takeReturned(channel)).toBeNull();
		send.mockRestore();
	});

	it('gives nothing back when an earlier try stored the message', async () => {
		const { app, backend, channel } = await start();
		let nonce = '';
		vi.spyOn(backend, 'sendMessage').mockImplementation(async (_c, m) => {
			nonce = m.nonce;
			throw Object.assign(new Error('no longer private'), { name: 'ChannelOpened' });
		});
		const page = backend.getMessages.bind(backend);
		vi.spyOn(backend, 'getMessages').mockImplementation(async (c, o) => {
			const got = await page(c, o);
			const stored = { ...got.messages.at(-1)!, id: 'stored', authorId: app.me!.id, content: 'for us only', createdAt: Date.now(), nonce };
			return { ...got, messages: [...got.messages, stored] };
		});
		await app.send(channel, 'for us only');
		expect(app.returned).toBeNull();
		const mine = app.conversation(channel).messages.filter((m) => m.content === 'for us only');
		expect(mine.map((m) => m.id)).toEqual(['stored']);
	});

	it('gives a reply back as a reply', async () => {
		const { app, backend, channel } = await start();
		const other = app.conversation(channel).messages.at(-1)!.id;
		vi.spyOn(backend, 'sendMessage').mockRejectedValue(Object.assign(new Error('no longer private'), { name: 'ChannelOpened' }));
		app.setReply(channel, other);
		await app.send(channel, 'for us only');
		expect(app.replyTo[channel]).toBeUndefined();
		expect(app.takeReturned(channel)).toBe('for us only');
		expect(app.replyTo[channel]).toBe(other);
	});

	it('gives the text back when the channel is no longer private', async () => {
		const { app, backend, channel } = await start();
		const opened = () => Promise.reject(Object.assign(new Error('no longer private'), { name: 'ChannelOpened' }));
		const send = vi.spyOn(backend, 'sendMessage').mockImplementation(opened);
		await app.send(channel, 'for us only');
		expect(app.error).toBe('no longer private');
		expect(app.returned?.text).toBe('for us only');
		expect(app.takeReturned('other')).toBeNull();
		expect(app.takeReturned(channel)).toBe('for us only');
		expect(app.conversation(channel).messages.some((m) => m.content === 'for us only')).toBe(false);
		// With a file it stays in the list, to be tried again.
		await app.send(channel, 'with a file', [new File(['x'], 'x.txt')]);
		expect(app.returned).toBeNull();
		expect(app.conversation(channel).messages.at(-1)!.delivery).toBe('failed');
		send.mockRestore();

		const mine = app.conversation(channel).messages.find((m) => m.authorId === app.me!.id && !m.id.startsWith('pending:'))!;
		const before = mine.content;
		vi.spyOn(backend, 'editMessage').mockImplementation(opened);
		expect(await app.edit(channel, mine.id, 'changed')).toBe(false);
		expect(app.conversation(channel).messages.find((m) => m.id === mine.id)!.content).toBe(before);
	});
});

describe('a community that was just joined', () => {
	it('keeps its voice channels when the event comes after they were loaded', async () => {
		const { app, c } = await start();
		const { categories, channels } = app.structure[c.id];
		const voice = [{ id: 'v1', communityId: c.id, categoryId: null, name: 'lounge', position: 9, kind: 'voice' as const }];
		app.structure[c.id] = { categories, channels, voice };
		app.handleEvent({ type: 'community.created', community: c, categories, channels, voice });
		expect(app.structure[c.id].voice?.map((v) => v.id)).toEqual(['v1']);
	});
});
