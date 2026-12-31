// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	const channel = app.structure[c.id].channels[0].id;
	await app.open(channel);
	return { app, backend, channel };
}

describe('delete: asked first, Shift skips the question', () => {
	it('asks, and deletes only once confirmed', async () => {
		const { app, channel } = await start();
		await app.send(channel, 'to delete');
		const m = app.conversation(channel).messages.at(-1)!;
		app.askDelete(channel, m.id, false);
		expect(app.deleting).toEqual({ conversationId: channel, messageId: m.id });
		expect(app.conversation(channel).messages.some((x) => x.id === m.id)).toBe(true);
		await app.confirmDelete();
		expect(app.deleting).toBeNull();
		expect(app.conversation(channel).messages.some((x) => x.id === m.id)).toBe(false);
	});

	it('deletes at once with Shift held, and cancel keeps the message', async () => {
		const { app, channel } = await start();
		await app.send(channel, 'one');
		await app.send(channel, 'two');
		const [a, b] = app.conversation(channel).messages.slice(-2);
		app.askDelete(channel, a.id, true);
		await Promise.resolve();
		await new Promise((r) => setTimeout(r, 0));
		expect(app.deleting).toBeNull();
		expect(app.conversation(channel).messages.some((x) => x.id === a.id)).toBe(false);
		app.askDelete(channel, b.id, false);
		app.cancelDelete();
		expect(app.deleting).toBeNull();
		expect(app.conversation(channel).messages.some((x) => x.id === b.id)).toBe(true);
	});
});

describe('edit and reactions', () => {
	it('edit shows the new text as edited', async () => {
		const { app, channel } = await start();
		await app.send(channel, 'first');
		const m = app.conversation(channel).messages.at(-1)!;
		await app.edit(channel, m.id, 'second');
		expect(app.conversation(channel).messages.at(-1)).toMatchObject({ content: 'second' });
		expect(app.conversation(channel).messages.at(-1)!.editedAt).toBeDefined();
	});

	it('a refused edit is told and reported as not done', async () => {
		const { app, backend, channel } = await start();
		await app.send(channel, 'first');
		const m = app.conversation(channel).messages.at(-1)!;
		vi.spyOn(backend, 'editMessage').mockRejectedValue(new Error('the server is busy'));
		expect(await app.edit(channel, m.id, 'second')).toBe(false);
		expect(app.error).toBe('Could not save the edit: the server is busy');
		expect(app.conversation(channel).messages.at(-1)!.content).toBe('first');
	});

	it('a reaction toggles on and off and who reacted is asked once', async () => {
		const { app, channel } = await start();
		await app.send(channel, 'x');
		const id = app.conversation(channel).messages.at(-1)!.id;
		await app.react(channel, id, '👍');
		expect(app.conversation(channel).messages.at(-1)!.reactions).toHaveLength(1);
		const tag = app.conversation(channel).messages.at(-1)!.reactions[0].tag!;
		await app.loadReactors(channel, id, tag);
		expect(app.reactorNames(id, tag, channel)).toHaveLength(1);
		await app.react(channel, id, '👍');
		expect(app.conversation(channel).messages.at(-1)!.reactions).toHaveLength(0);
	});

	it('a reaction event of someone else changes the count', async () => {
		const { app, channel } = await start();
		await app.send(channel, 'x');
		const id = app.conversation(channel).messages.at(-1)!.id;
		app.handleEvent({ type: 'reaction.changed', conversationId: channel, messageId: id, tag: 't', emoji: '🎉', userId: 'other', added: true, count: 2 });
		expect(app.conversation(channel).messages.at(-1)!.reactions).toMatchObject([{ emoji: '🎉', count: 2 }]);
	});
});

describe('pins', () => {
	it('pins, lists and unpins, and marks pinned messages', async () => {
		const { app, channel } = await start();
		await app.send(channel, 'keep');
		const id = app.conversation(channel).messages.at(-1)!.id;
		await app.setPinned(channel, id, true);
		expect(app.isPinned(channel, id)).toBe(true);
		expect(app.pinsOf(channel).map((p) => p.message.id)).toEqual([id]);
		await app.setPinned(channel, id, false);
		expect(app.isPinned(channel, id)).toBe(false);
	});
});

describe('jump to a message', () => {
	it('loads the page around a message that is not loaded, and can return to the latest', async () => {
		const { app, channel } = await start();
		const all = app.conversation(channel).messages;
		const oldest = all[0].id;
		expect(await app.jumpTo(channel, oldest)).toBe(true);
		expect(app.conversation(channel).messages.some((m) => m.id === oldest)).toBe(true);
		await app.loadLatest(channel);
		expect(app.conversation(channel).hasNewer).toBe(false);
		expect(app.conversation(channel).messages.at(-1)!.id).toBe(all.at(-1)!.id);
	});

	it('a message that is not in the page after a jump is not inserted into a gap', async () => {
		const { app, channel } = await start();
		const first = app.conversation(channel).messages[0].id;
		const count = app.conversation(channel).messages.length;
		app.conversation(channel).hasNewer = true;
		app.handleEvent({
			type: 'message.created',
			message: { id: 'zzz', conversationId: channel, authorId: 'other', content: 'new', createdAt: 9, reactions: [], attachments: [], delivery: 'sent' }
		});
		expect(app.conversation(channel).messages).toHaveLength(count);
		expect(first).toBeDefined();
	});
});

describe('read state events', () => {
	it('an open conversation is read only while somebody can see it', async () => {
		const { app, channel, backend } = await start();
		const read = vi.spyOn(backend, 'markRead');
		const message = { conversationId: channel, authorId: 'other', content: 'new', createdAt: Date.now() + 1000, reactions: [], attachments: [], delivery: 'sent' as const };
		app.attend(false);
		app.handleEvent({ type: 'message.created', message: { ...message, id: 'zz1' } });
		app.handleEvent({ type: 'message.created', message: { ...message, id: 'zz2' } });
		expect(read).not.toHaveBeenCalled();
		app.attend(true);
		expect(read.mock.calls).toEqual([[channel, 'zz2']]);
		app.handleEvent({ type: 'message.created', message: { ...message, id: 'zz3' } });
		expect(read).toHaveBeenLastCalledWith(channel, 'zz3');
	});

	it('another device reading up to the newest clears the badge', async () => {
		const { app, backend } = await start();
		const [, second] = app.structure[app.communities[0].id].channels;
		await app.open(second.id);
		await app.open(app.structure[app.communities[0].id].channels[0].id);
		const last = app.conversation(second.id).messages.at(-1)!.id;
		app.readStates = { ...app.readStates, [second.id]: { conversationId: second.id, lastReadId: null, unread: 3, mentions: 1 } };
		app.handleEvent({ type: 'read.updated', conversationId: second.id, lastReadId: last, mentions: 0 });
		expect(app.unreadFor(second.id)).toMatchObject({ unread: 0, mentions: 0 });
		void backend;
	});

	const elsewhere = async () => {
		const { app } = await start();
		const [first, second] = app.structure[app.communities[0].id].channels;
		await app.open(first.id);
		const say = (id: string) =>
			app.handleEvent({ type: 'message.created', message: { id, conversationId: second.id, authorId: 'u-ada', content: 'hi', createdAt: 1, attachments: [], reactions: [], delivery: 'sent' } });
		const read = (lastReadId: string, mentions = 0) => app.handleEvent({ type: 'read.updated', conversationId: second.id, lastReadId, mentions });
		app.readStates = {};
		return { app, id: second.id, say, read };
	};

	it('clears the badge of a conversation never opened', async () => {
		const { app, id, say, read } = await elsewhere();
		say('zz1');
		say('zz2');
		read('zz2');
		expect(app.unreadFor(id)).toMatchObject({ unread: 0, mentions: 0 });
	});

	it('a read behind the newest message keeps the badge', async () => {
		const { app, id, say, read } = await elsewhere();
		say('zz1');
		say('zz2');
		app.readStates = { [id]: { ...app.readStates[id], mentions: 2 } };
		read('zz1', 1);
		expect(app.unreadFor(id)).toMatchObject({ unread: 2, mentions: 1 });
	});

	it('a read elsewhere never raises the mentions: the message counts them itself', async () => {
		const { app, id, say, read } = await elsewhere();
		say('zz1');
		read('zz1', 1);
		expect(app.unreadFor(id)).toMatchObject({ mentions: 0 });
	});

	it('knows the newest message from the start', async () => {
		const { app, id, read } = await elsewhere();
		app.readStates = { [id]: { conversationId: id, lastReadId: null, unread: 1, mentions: 0, newestId: 'zz5' } };
		read('zz4');
		expect(app.unreadFor(id)).toMatchObject({ unread: 1 });
		read('zz5');
		expect(app.unreadFor(id)).toMatchObject({ unread: 0 });
	});

	it('a message after the read counts again, and an older read changes nothing', async () => {
		const { app, id, say, read } = await elsewhere();
		say('zz2');
		read('zz2');
		say('zz1');
		expect(app.unreadFor(id)).toMatchObject({ unread: 0 });
		say('zz3');
		expect(app.unreadFor(id)).toMatchObject({ unread: 1 });
		read('zz1', 5);
		expect(app.unreadFor(id)).toMatchObject({ unread: 1, mentions: 0 });
	});
});

describe('attachments', () => {
	it('refuses a file that is too large before uploading', async () => {
		const { app, channel } = await start();
		const big = new File([new Uint8Array(1)], 'big.bin');
		Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 });
		await app.send(channel, 'with file', [big]);
		expect(app.error).toMatch(/larger than 25 MB/);
		expect(app.conversation(channel).messages.some((m) => m.content === 'with file')).toBe(false);
	});
});

describe('the limit of the server', () => {
	const sized = (size: number) => {
		const file = new File([new Uint8Array(1)], 'big.bin');
		Object.defineProperty(file, 'size', { value: size });
		return file;
	};

	it('is asked for the conversation the file goes to, each time', async () => {
		const { app, backend, channel } = await start();
		const asked = vi.spyOn(backend, 'fileLimit').mockReturnValue({ bytes: 1000, megabytes: 1 });
		await app.send(channel, 'over', [sized(1001)]);
		expect(app.error).toBe('That file is larger than 1 MB, the most this server takes.');
		expect(asked).toHaveBeenCalledWith(channel);
		asked.mockReturnValue({ bytes: 2000, megabytes: 2 });
		await app.send(channel, 'fits now', [sized(1001)]);
		expect(app.conversation(channel).messages.some((m) => m.content === 'fits now')).toBe(true);
	});
});

describe('sending files', () => {
	const file = (name: string) => new File(['x'], name);

	it('says why the server refused one: too large, or the storage is full', async () => {
		const { app, backend, channel } = await start();
		const upload = vi.spyOn(backend, 'uploadAttachment');
		upload.mockRejectedValueOnce(new Error('That file is larger than this server takes.'));
		await app.send(channel, 'big', [file('a')]);
		expect(app.error).toBe('That file is larger than this server takes.');
		app.error = null;
		upload.mockRejectedValueOnce(new Error('QuotaExceeded (413): your files on this server are full'));
		await app.send(channel, 'full', [file('b')]);
		expect(app.error).toBe('your files on this server are full');
	});

	/** An upload that notes how many run at the same time. */
	function counted(backend: MockBackend) {
		const real = backend.uploadAttachment.bind(backend);
		const seen = { now: 0, most: 0, names: [] as string[] };
		vi.spyOn(backend, 'uploadAttachment').mockImplementation(async (c, f) => {
			seen.most = Math.max(seen.most, ++seen.now);
			await new Promise((r) => setTimeout(r, 1));
			seen.now--;
			seen.names.push(f.name);
			return real(c, f);
		});
		return seen;
	}

	it('uploads the files of a message one after another', async () => {
		const { app, backend, channel } = await start();
		const seen = counted(backend);
		await app.send(channel, 'three', [file('a'), file('b'), file('c')]);
		expect(seen).toEqual({ now: 0, most: 1, names: ['a', 'b', 'c'] });
	});
});

describe('reconnecting', () => {
	it('lists the read states again when the connection comes up: what arrived meanwhile counts as unread', async () => {
		const { app, backend } = await start();
		const known = await backend.getReadStates();
		expect(known.length).toBeGreaterThan(0);
		const other = known.find((r) => r.conversationId !== app.activeId)!;
		app.readStates = {};
		app.handleEvent({ type: 'connection', connected: true });
		await new Promise((r) => setTimeout(r, 10));
		expect(app.readStates[other.conversationId]).toMatchObject({ unread: other.unread });
	});

	it('keeps a message that arrived live while the snapshot was on its way (the snapshot predates it)', async () => {
		const { app, backend } = await start();
		const known = await backend.getReadStates();
		const other = known.find((r) => r.conversationId !== app.activeId)!;
		const stale = known.map((r) => (r.conversationId === other.conversationId ? { ...r, unread: 0, mentions: 0 } : r));
		let release!: () => void;
		backend.getReadStates = async () => {
			await new Promise<void>((r) => (release = r));
			return stale;
		};
		app.readStates = {};
		app.handleEvent({ type: 'connection', connected: true });
		app.handleEvent({
			type: 'message.created',
			message: { id: 'zz-live', conversationId: other.conversationId, authorId: 'someone-else', content: 'ping', createdAt: Date.now(), attachments: [] } as never
		});
		release();
		await new Promise((r) => setTimeout(r, 10));
		expect(app.readStates[other.conversationId]?.unread).toBe(1);
	});
});

describe('a message that could be read late (K14)', () => {
	const message = (conversationId: string, content: string) => ({ id: 'zz-late', conversationId, authorId: 'u-ada', content, createdAt: Date.now(), reactions: [], attachments: [], delivery: 'sent' as const });

	it('takes the place of the waiting one and is not counted again', async () => {
		const { app } = await start();
		const [, other] = app.structure[app.communities[0].id].channels;
		await app.open(other.id);
		await app.open(app.structure[app.communities[0].id].channels[0].id);
		app.readStates = {};
		app.handleEvent({ type: 'message.created', message: message(other.id, 'Waiting') });
		app.handleEvent({ type: 'message.created', message: message(other.id, 'readable'), late: true });
		expect(app.conversation(other.id).messages.filter((m) => m.id === 'zz-late').map((m) => m.content)).toEqual(['readable']);
		expect(app.unreadFor(other.id)).toMatchObject({ unread: 1, mentions: 0 });
	});

	it('is not added where it is not shown', async () => {
		const { app, channel } = await start();
		app.handleEvent({ type: 'message.created', message: message(channel, 'readable'), late: true });
		expect(app.conversation(channel).messages.some((m) => m.id === 'zz-late')).toBe(false);
	});

	it('takes its place in a page that is still on its way', async () => {
		const { app, backend } = await start();
		const [, other] = app.structure[app.communities[0].id].channels;
		let release!: () => void;
		backend.getMessages = async () => {
			await new Promise<void>((r) => (release = r));
			return { messages: [message(other.id, 'Waiting')], hasMore: false };
		};
		const opened = app.open(other.id);
		app.handleEvent({ type: 'message.created', message: message(other.id, 'readable'), late: true });
		release();
		await opened;
		expect(app.conversation(other.id).messages.map((m) => m.content)).toEqual(['readable']);
	});

	it('counts no mention in a message that was read already', async () => {
		const { app } = await start();
		const [, other] = app.structure[app.communities[0].id].channels;
		app.readStates = { [other.id]: { conversationId: other.id, lastReadId: 'zz-zz', unread: 1, mentions: 0 } };
		app.handleEvent({ type: 'message.created', message: message(other.id, `hi <@${app.me!.id}>`), late: true });
		expect(app.unreadFor(other.id)).toMatchObject({ unread: 1, mentions: 0 });
	});

	it('is not counted when the counts of the start had it already', async () => {
		const { app } = await start();
		const [, other] = app.structure[app.communities[0].id].channels;
		const hi = (id: string, late = false) => app.handleEvent({ type: 'message.created', message: { ...message(other.id, `hi <@${app.me!.id}>`), id }, late });
		app.readStates = { [other.id]: { conversationId: other.id, lastReadId: null, unread: 1, mentions: 1, newestId: 'zz-late' } };
		app.handleEvent({ type: 'message.created', message: message(other.id, 'Waiting') });
		hi('zz-late', true);
		hi('zz-late');
		expect(app.unreadFor(other.id)).toMatchObject({ unread: 1, mentions: 1 });
		hi('zz-later');
		expect(app.unreadFor(other.id)).toMatchObject({ unread: 2, mentions: 2 });
	});

	it('counts a mention that could not be seen before', async () => {
		const { app } = await start();
		const [, other] = app.structure[app.communities[0].id].channels;
		app.readStates = {};
		app.handleEvent({ type: 'message.created', message: message(other.id, 'Waiting') });
		app.handleEvent({ type: 'message.created', message: message(other.id, `hi <@${app.me!.id}>`), late: true });
		expect(app.unreadFor(other.id)).toMatchObject({ unread: 1, mentions: 1 });
	});
});

describe('a message sent', () => {
	it('has a name of 16 random bytes, under which its event replaces the waiting copy', async () => {
		const { app, backend, channel } = await start();
		let nonce = '';
		backend.sendMessage = async (c, m) => {
			nonce = m.nonce;
			// The server's event comes before the answer.
			app.handleEvent({ type: 'message.created', message: { id: 'zz-mine', conversationId: c, authorId: app.me!.id, content: m.content, createdAt: Date.now(), reactions: [], attachments: [], delivery: 'sent', nonce: m.nonce } });
			expect(app.conversation(c).messages.filter((x) => x.content === 'once')).toHaveLength(1);
			throw new Error('the answer is lost');
		};
		await app.send(channel, 'once');
		expect(nonce).toMatch(/^[A-Za-z0-9_-]{21}[AQgw]$/);
		expect(app.conversation(channel).messages.filter((x) => x.content === 'once').map((x) => [x.id, x.delivery])).toEqual([['zz-mine', 'sent']]);
	});
});

// Ported from the desktop's state_tests.rs mention and command tests.
describe('mentions and commands', () => {
	it('sending turns @names into <@fid> and sends who is mentioned', async () => {
		const { app, backend, channel } = await start();
		const sent: { content: string; mentions?: unknown }[] = [];
		const real = backend.sendMessage.bind(backend);
		backend.sendMessage = (c, m) => (sent.push({ content: m.content, mentions: m.mentions }), real(c, m));
		await app.send(channel, 'hi @Ada Lindqvist and `@Bo Takahashi`');
		expect(sent[0].content).toBe('hi <@u-ada> and `@Bo Takahashi`');
		expect(sent[0].mentions).toEqual({ users: ['u-ada'], roles: [], everyone: false });
		expect(app.mentionText('hi <@u-ada> <@&r1> <@zz>', channel)).toBe('hi @Ada Lindqvist <@&r1> <@zz>');
	});

	it('roles are offered when mentionable, all roles and @everyone with the permission, not in DMs', async () => {
		const { app, channel } = await start();
		const g = app.communities[0].id;
		const role = (id: string, name: string, mentionable: boolean) => ({ id, name, position: 1, hoist: false, mentionable });
		const r = app.roster[g];
		app.roster[g] = { ...r, roles: [role('r1', 'Mods', true), role('r2', 'Staff', false)], mentionEveryone: false };
		const offered = () => app.mentionables(channel).map((m) => m.name);
		expect(offered()).toContain('Mods');
		expect(offered()).not.toContain('Staff');
		expect(offered()).not.toContain('everyone');
		expect(offered()).not.toContain('Mira Voss');
		app.roster[g] = { ...app.roster[g], mentionEveryone: true };
		expect(offered()).toEqual(expect.arrayContaining(['Mods', 'Staff', 'everyone']));
		const dm = app.dms[0].id;
		expect(app.mentionables(dm).every((m) => m.kind === 'user')).toBe(true);
		// A role the sender may not mention is left as plain text.
		app.roster[g] = { ...app.roster[g], mentionEveryone: false };
		expect(app.mentionables(channel).some((m) => m.name === 'Staff')).toBe(false);
	});

	it('commands come from the bots that are still members', async () => {
		const { app, channel } = await start();
		const g = app.communities[0].id;
		const cmd = (bot: string, name: string) => ({ bot, name, description: '', options: [] });
		app.commands[g] = [cmd('u-ada', 'roll'), cmd('ghost', 'boo')];
		expect(app.commandCandidates(channel, 'ro').map((c) => c.name)).toEqual(['roll']);
		expect(app.commandCandidates(channel, '')).toHaveLength(1);
		expect(app.commandCandidates(app.dms[0].id, '')).toEqual([]);
	});

	it('another user pinning a message updates the pins of an open channel live', async () => {
		const { app, backend, channel } = await start();
		expect(app.pinsOf(channel)).toEqual([]);
		const first = app.conversation(channel).messages[0];
		await backend.setPinned(channel, first.id, true);
		(backend as unknown as { emit(e: unknown): void }).emit({ type: 'pins.changed', conversationId: channel });
		await new Promise((r) => setTimeout(r, 0));
		expect(app.pinsOf(channel).map((p) => p.message.id)).toEqual([first.id]);
	});

	it('someone added to a group DM shows in the chat, at once and after a reload', async () => {
		const { app, backend } = await start();
		const dm = app.dms[0].id;
		const list = [{ at: 5, added: ['u-ada'], removed: [] as string[] }];
		backend.participantChanges = async () => list;
		await app.loadParticipantChanges(dm);
		expect(app.participantChanges[dm]).toHaveLength(1);
		list.push({ at: 6, added: [], removed: ['u-ada'] });
		(backend as unknown as { emit(e: unknown): void }).emit({ type: 'participants.changed', conversationId: dm });
		await new Promise((r) => setTimeout(r, 0));
		expect(app.participantChanges[dm].map((c) => c.at)).toEqual([5, 6]);
	});

	it('opening a channel focuses its community, a DM none', async () => {
		const { app, backend, channel } = await start();
		const seen: (string | null)[] = [];
		backend.focus = async (c) => void seen.push(c);
		await app.open(channel);
		await app.open(app.dms[0].id);
		expect(seen).toEqual([app.communities[0].id, null]);
	});
});
