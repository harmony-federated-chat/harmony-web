// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The thread flows of the desktop's `threads.rs` app tests, on the mock backend: a thread is a
// conversation of its own, started from a message, read when open, deleted after asking.
import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

const flush = () => new Promise((r) => setTimeout(r, 0));

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	const channel = app.structure[c.id].channels[0].id;
	await app.open(channel);
	await app.send(channel, 'a message to talk about');
	const origin = app.conversation(channel).messages.at(-1)!;
	return { app, backend, channel, origin, community: c.id };
}

describe('threads', () => {
	it('starts from a message, and its messages stay out of the channel', async () => {
		const { app, channel, origin } = await start();
		app.threads.askStart(channel, origin.id);
		app.threads.starting!.name = '  Plans  ';
		const t = (await app.threads.start())!;
		expect(t.name).toBe('Plans');
		expect(app.threads.starting).toBeNull();
		expect(app.threads.list.ofMessage(channel, origin.id)?.id).toBe(t.id);
		const before = app.conversation(channel).messages.length;
		await app.open(t.id, true);
		await app.send(t.id, 'in the thread');
		await flush();
		expect(app.conversation(t.id).messages.map((m) => m.content)).toEqual(['in the thread']);
		expect(app.conversation(channel).messages).toHaveLength(before);
		// The thread counts it and, being our own, has nothing unread.
		const info = app.threads.list.get(channel, t.id)!;
		expect(info.messageCount).toBe(1);
		expect(app.threads.list.unreadIn(channel)).toBe(0);
	});

	it('refuses an empty name', async () => {
		const { app, channel, origin } = await start();
		app.threads.askStart(channel, origin.id);
		expect(await app.threads.start()).toBeUndefined();
		expect(app.threads.starting?.error).toBe('Give the thread a name.');
	});

	it('a thread read while watched leaves no dot, an unwatched one has one', async () => {
		const { app, channel, origin } = await start();
		app.threads.askStart(channel, origin.id);
		app.threads.starting!.name = 'T';
		const t = (await app.threads.start())!;
		const other = (id: string) => ({
			type: 'message.created' as const,
			message: {
				id,
				conversationId: t.id,
				authorId: 'someone',
				content: 'hi',
				createdAt: Date.now(),
				reactions: [],
				attachments: [],
				delivery: 'sent' as const,
				inThread: true
			}
		});
		// Someone else wrote: the thread shows news.
		app.handleEvent(other('m-1'));
		expect(app.threads.list.unreadIn(channel)).toBe(1);
		// Nothing leaks into the channel's badge.
		expect(app.unreadFor(channel).unread).toBe(0);
		// Shown beside the chat, the next message counts as read.
		const stop = app.watch(t.id);
		await flush();
		app.handleEvent(other('m-2'));
		await flush();
		expect(app.conversation(t.id).messages.map((m) => m.id)).toContain('m-2');
		expect(app.threads.list.get(channel, t.id)!.lastRead).toBe('m-2');
		expect(app.threads.list.unreadIn(channel)).toBe(0);
		// Not while the window is out of use; then once it is used again.
		app.attend(false);
		app.handleEvent(other('m-3'));
		expect(app.threads.list.unreadIn(channel)).toBe(1);
		app.attend(true);
		expect(app.threads.list.get(channel, t.id)!.lastRead).toBe('m-3');
		stop();
		expect(app.isWatched(t.id)).toBe(false);
	});

	it('deleting a thread asks first, and removes it', async () => {
		const { app, channel, origin } = await start();
		app.threads.askStart(channel, origin.id);
		app.threads.starting!.name = 'T';
		const t = (await app.threads.start())!;
		app.threads.deleting = { channel, thread: t.id };
		expect(app.threads.list.get(channel, t.id)).toBeDefined();
		expect(await app.threads.confirmDelete()).toBe(channel);
		expect(app.threads.list.get(channel, t.id)).toBeUndefined();
		expect(app.threads.deleting).toBeNull();
	});

	it('a forum post uploads its files one after another', async () => {
		const { app, backend, channel } = await start();
		const real = backend.uploadAttachment.bind(backend);
		let now = 0;
		let most = 0;
		vi.spyOn(backend, 'uploadAttachment').mockImplementation(async (c, f) => {
			most = Math.max(most, ++now);
			await new Promise((r) => setTimeout(r, 1));
			now--;
			return real(c, f);
		});
		app.threads.askPost(channel);
		app.threads.posting!.title = 'Files';
		app.threads.posting!.body = 'Three.';
		app.threads.posting!.files = ['a', 'b', 'c'].map((n) => new File(['x'], n));
		expect(await app.threads.post()).toBeDefined();
		expect(most).toBe(1);
	});

	it('a forum post is a thread with a first message', async () => {
		const { app, channel } = await start();
		app.threads.askPost(channel);
		app.threads.posting!.title = 'Question';
		app.threads.posting!.body = 'How?';
		const t = (await app.threads.post())!;
		await flush();
		expect(t.name).toBe('Question');
		await app.open(t.id, true);
		expect(app.conversation(t.id).messages.map((m) => m.content)).toEqual(['How?']);
		app.threads.askPost(channel);
		expect(await app.threads.post()).toBeUndefined();
		expect(app.threads.posting?.error).toBe('A post needs a title and a first message.');
	});

	it('a post sent again after a lost answer keeps its name', async () => {
		const { app, channel } = await start();
		const names: string[] = [];
		vi.spyOn(app.backend, 'createForumPost').mockImplementation(async (_c, _t, m) => {
			names.push(m.nonce);
			throw new Error('lost');
		});
		app.threads.askPost(channel);
		app.threads.posting!.title = 'Question';
		app.threads.posting!.body = 'How?';
		await app.threads.post();
		await app.threads.post();
		app.threads.posting!.body = 'How else?';
		await app.threads.post();
		expect(atob(names[0].replaceAll('-', '+').replaceAll('_', '/'))).toHaveLength(16);
		expect(names[1]).toBe(names[0]);
		expect(names[2]).not.toBe(names[0]);
	});

	it('a post with another file of the same name is another post', async () => {
		const { app, channel } = await start();
		const names: string[] = [];
		vi.spyOn(app.backend, 'createForumPost').mockImplementation(async (_c, _t, m) => {
			names.push(m.nonce);
			throw new Error('lost');
		});
		app.threads.askPost(channel);
		app.threads.posting!.title = 'Question';
		app.threads.posting!.body = 'How?';
		const post = async (content: string, lastModified: number) => {
			app.threads.posting!.files = [new File([content], 'photo.jpg', { lastModified })];
			await app.threads.post();
		};
		await post('old', 1);
		await post('old', 1);
		await post('better', 1);
		await post('better', 2);
		expect(names[1]).toBe(names[0]);
		expect(new Set(names).size).toBe(3);
	});

	it('a forum post takes attachments for its first message', async () => {
		const { app, channel } = await start();
		app.threads.askPost(channel);
		app.threads.posting!.title = 'Photo';
		app.threads.posting!.body = 'Look';
		app.threads.posting!.files = [new File(['x'], 'a.txt')];
		const t = (await app.threads.post())!;
		await flush();
		await app.open(t.id, true);
		expect(app.conversation(t.id).messages[0].attachments.map((x) => x.name)).toEqual(['a.txt']);
	});

	it('renames, archives and locks through the host', async () => {
		const { app, channel, origin } = await start();
		app.threads.askStart(channel, origin.id);
		app.threads.starting!.name = 'T';
		const t = (await app.threads.start())!;
		await app.threads.update(t, { name: 'New', locked: true });
		const info = app.threads.list.get(channel, t.id)!;
		expect(info.name).toBe('New');
		expect(info.locked).toBe(true);
		await app.threads.update(info, { archived: true });
		expect(app.threads.isArchived(app.threads.list.get(channel, t.id)!)).toBe(true);
	});

	it('keeps a mark that comes before the page or the pin with its message is shown', async () => {
		const { app, channel, origin } = await start();
		app.threads.askStart(channel, origin.id);
		app.threads.starting!.name = 'T';
		const t = (await app.threads.start())!;
		const check = (messageId: string, device?: 'unapproved' | 'unchecked') =>
			app.handleEvent({ type: 'message.checked', conversationId: channel, messageId, device });
		// Nothing with these is loaded yet; then a page asked for before is.
		check('late-1', 'unapproved');
		check('late-2', 'unchecked');
		const page = { ...origin, content: 'forged', device: undefined };
		const inChannel = { ...page, id: 'late-1' };
		const inThread = { ...page, id: 'late-1', conversationId: t.id, channelId: channel, inThread: true };
		expect(app.deviceMark(inChannel)).toBe('unapproved');
		expect(app.deviceMark(inThread)).toBe('unapproved');
		expect(app.deviceMark({ ...page, id: 'late-2' })).toBe('unchecked');
		// Another channel's message with the same id is another message, maybe another server's.
		expect(app.deviceMark({ ...inChannel, conversationId: 'elsewhere' })).toBeUndefined();
		// What the page itself says is not made milder.
		expect(app.deviceMark({ ...page, id: 'late-2', device: 'unapproved' })).toBe('unapproved');
		check('late-1');
		expect(app.deviceMark(inChannel)).toBeUndefined();
	});

	it('a mark for the device of a message comes and goes, in the channel and in a thread', async () => {
		const { app, channel, origin } = await start();
		app.threads.askStart(channel, origin.id);
		app.threads.starting!.name = 'T';
		const t = (await app.threads.start())!;
		await app.open(t.id, true);
		await app.send(t.id, 'first');
		await flush();
		const inThread = app.conversation(t.id).messages.at(-1)!.id;
		const count = app.conversation(channel).messages.length;
		for (const [id, conv] of [[origin.id, channel], [inThread, t.id]]) {
			const shown = () => app.conversation(conv).messages.find((m) => m.id === id)!;
			const { content, authorId } = shown();
			app.handleEvent({ type: 'message.checked', conversationId: channel, messageId: id, device: 'unchecked' });
			expect(shown().device).toBe('unchecked');
			app.handleEvent({ type: 'message.checked', conversationId: channel, messageId: id, device: 'unapproved' });
			expect(shown()).toMatchObject({ device: 'unapproved', content });
			expect(shown().editedAt).toBeUndefined();
			app.handleEvent({ type: 'message.checked', conversationId: channel, messageId: id });
			expect(shown().device).toBeUndefined();
			// An edit brings its own, and takes none away: the message itself may have it.
			app.handleEvent({ type: 'message.edited', conversationId: channel, messageId: id, authorId, content: 'x', device: 'unapproved' });
			expect(shown().device).toBe('unapproved');
			app.handleEvent({ type: 'message.edited', conversationId: channel, messageId: id, authorId, content: 'y' });
			expect(shown()).toMatchObject({ device: 'unapproved', content: 'y' });
			app.handleEvent({ type: 'message.edited', conversationId: channel, messageId: id, authorId, content: 'z', device: 'unchecked' });
			expect(shown().device).toBe('unapproved');
		}
		// It is no new message.
		expect(app.conversation(channel).messages).toHaveLength(count);
	});

	it('a thread edit event for a message reaches the thread conversation', async () => {
		const { app, channel, origin } = await start();
		app.threads.askStart(channel, origin.id);
		app.threads.starting!.name = 'T';
		const t = (await app.threads.start())!;
		await app.open(t.id, true);
		await app.send(t.id, 'first');
		await flush();
		const m = app.conversation(t.id).messages.at(-1)!;
		// The host names edits by channel.
		app.handleEvent({ type: 'message.edited', conversationId: channel, messageId: m.id, authorId: m.authorId, content: 'second' });
		expect(app.conversation(t.id).messages.at(-1)!.content).toBe('second');
		// Nobody else can edit it, whatever the host says.
		app.handleEvent({ type: 'message.edited', conversationId: channel, messageId: m.id, authorId: 'mallory@x', content: 'third' });
		expect(app.conversation(t.id).messages.at(-1)!.content).toBe('second');
		app.handleEvent({ type: 'message.deleted', conversationId: channel, messageId: m.id });
		expect(app.conversation(t.id).messages).toHaveLength(0);
	});
});
