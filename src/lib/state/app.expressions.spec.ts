// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Custom emoji, stickers and the emoji picker in the app state (desktop `expressions.rs`,
// `state_tests.rs`).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';
import { DRAFT_PREFIX } from '../logic/dm-draft';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	const channel = app.structure[c.id].channels[0].id;
	await app.open(channel);
	return { app, backend, community: c.id, channel };
}

const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'Party Parrot.png', { type: 'image/png' });

describe('the community expressions', () => {
	it('are loaded with the community and belong to its channels, not to a DM', async () => {
		const { app, community, channel } = await start();
		const party = app.expressions[community].emoji.find((e) => e.name === 'party')!;
		expect(party).toBeDefined();
		expect(app.pickerEmoji(channel)).toContain(party);
		expect(app.pickerStickers(channel).length).toBeGreaterThan(0);
		const dm = app.dms[0].id;
		expect(app.pickerEmoji(dm)).toEqual([]);
		expect(app.pickerStickers(dm)).toEqual([]);
	});

	it('become tokens when a message is sent', async () => {
		const { app, community, channel } = await start();
		const party = app.expressions[community].emoji.find((e) => e.name === 'party')!;
		await app.send(channel, 'hi :party: :nope: at 12:30:45');
		expect(app.conversation(channel).messages.at(-1)!.content).toBe(`hi <:party:${party.id}> :nope: at 12:30:45`);
	});

	it('a sticker goes out as a message without text, and one of another community does not', async () => {
		const { app, community, channel } = await start();
		const sticker = app.expressions[community].stickers[0];
		const before = app.conversation(channel).messages.length;
		await app.sendSticker(channel, 'S-unknown');
		expect(app.conversation(channel).messages).toHaveLength(before);
		await app.sendSticker(channel, sticker.id);
		const m = app.conversation(channel).messages.at(-1)!;
		expect(m.sticker).toBe(sticker.id);
		expect(m.content).toBe('');
		expect(m.delivery).toBe('sent');
	});
});

describe('live changes', () => {
	it('a change by someone else shows in the lists without a reload', async () => {
		const { app, backend, community, channel } = await start();
		await backend.createEmoji(community, 'fresh', png());
		expect(app.pickerEmoji(channel).some((e) => e.name === 'fresh')).toBe(false);
		app.handleEvent({ type: 'expressions.changed', communityId: community });
		await new Promise((r) => setTimeout(r, 0));
		expect(app.pickerEmoji(channel).some((e) => e.name === 'fresh')).toBe(true);
	});
});

describe('emoji usage in the app', () => {
	it('reacting counts as a use, taking it back does not, and the quick reactions follow', async () => {
		const { app, channel } = await start();
		expect(app.quickReactions(channel)).toEqual(['👍', '❤️', '😂']);
		await app.send(channel, 'x');
		const m = app.conversation(channel).messages.at(-1)!;
		await app.react(channel, m.id, '🔥');
		expect(app.quickReactions(channel)).toEqual(['🔥', '👍', '❤️']);
		await app.react(channel, m.id, '🔥');
		expect(app.emojiUsage.used['🔥'].count).toBe(1);
		await app.react(channel, m.id, '🔥');
		await app.react(channel, m.id, '🎉');
		expect(app.quickReactions(channel)).toEqual(['🔥', '🎉', '👍']);
	});

	it('picking into the composer counts, and custom emoji of another community are skipped in the quick row', async () => {
		const { app, community, channel } = await start();
		const party = app.expressions[community].emoji[0];
		app.noteEmoji(`<:${party.name}:${party.id}>`);
		app.noteEmoji('<:gone:E-other>');
		expect(app.quickReactions(channel)[0]).toBe(`<:${party.name}:${party.id}>`);
		expect(app.quickReactions(channel)).not.toContain('<:gone:E-other>');
	});

	afterEach(() => vi.unstubAllGlobals());

	it('is kept on this device', async () => {
		const kept = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v)
		});
		const { app } = await start();
		app.noteEmoji('🦀');
		const again = new AppState(new MockBackend({ latencyMs: 0, simulate: false }));
		await again.init();
		expect(again.emojiUsage.top(5, Date.now(), () => true)).toContain('🦀');
	});
});

describe('managing emoji and stickers', () => {
	it('is for those with the permission', async () => {
		const { app, community } = await start();
		expect(app.canManageExpressions(community)).toBe(true);
	});

	it('adds, renames and deletes an emoji', async () => {
		const { app, community } = await start();
		const n = app.expressions[community].emoji.length;
		expect(await app.createEmoji(community, 'parrot', png())).toBe('Added :parrot:');
		expect(app.expressions[community].emoji).toHaveLength(n + 1);
		const e = app.expressions[community].emoji.find((x) => x.name === 'parrot')!;
		expect(await app.renameEmoji(community, e.id, 'parrot2')).toBe('Renamed to :parrot2:');
		expect(app.expressions[community].emoji.some((x) => x.name === 'parrot2')).toBe(true);
		expect(await app.deleteExpression(community, 'emoji', e.id)).toBe('Deleted.');
		expect(app.expressions[community].emoji).toHaveLength(n);
	});

	it('adds, changes and deletes a sticker', async () => {
		const { app, community } = await start();
		const n = app.expressions[community].stickers.length;
		expect(await app.createSticker(community, 'hello', 'Says hello', png())).toBe('Added the sticker hello');
		const s = app.expressions[community].stickers.find((x) => x.name === 'hello')!;
		expect(s.description).toBe('Says hello');
		expect(await app.updateSticker(community, s.id, 'hello2', '')).toBe('Saved the sticker hello2');
		expect(app.expressions[community].stickers.find((x) => x.id === s.id)!.description).toBe('');
		expect(await app.deleteExpression(community, 'sticker', s.id)).toBe('Deleted.');
		expect(app.expressions[community].stickers).toHaveLength(n);
	});

	it('refuses a bad name, a taken name, a big picture and an unreadable file before anything is sent', async () => {
		const { app, community } = await start();
		expect(await app.createEmoji(community, 'A', png())).toBe('A name is 2 to 32 characters: a-z, 0-9 and _.');
		const taken = app.expressions[community].emoji[0].name;
		expect(await app.createEmoji(community, taken, png())).toMatch(/taken|exists/i);
		const big = new File([new Uint8Array(512 * 1024 + 1)], 'big.png', { type: 'image/png' });
		expect(await app.createEmoji(community, 'big', big)).toBe('big.png is larger than 512 KB, the most this picture can be.');
		const bigSticker = new File([new Uint8Array(1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
		expect(await app.createSticker(community, 'big', '', bigSticker)).toBe('big.png is larger than 1024 KB, the most this picture can be.');
		const text = new File(['hello'], 'x.png', { type: 'image/png' });
		expect(await app.createEmoji(community, 'texty', text)).toBe('x.png is not a PNG, GIF or WebP picture.');
		expect(await app.createSticker(community, 'long', 'x'.repeat(101), png())).toBe('A description is at most 100 characters.');
	});
});

describe('the preview line of a message', () => {
	it('strips the formatting, names the mentioned people and says [sticker] for a sticker', async () => {
		const { app, community, channel } = await start();
		const [other] = Object.values(app.users).filter((u) => u.id !== app.meId);
		const m = (content: string, sticker?: string) => ({ ...app.conversation(channel).messages[0], content, sticker });
		expect(app.snippetOf(m('**bold** and <@' + other.id + '> <@u-unknown>'))).toBe(`bold and @${app.userName(other.id)} @u-unknown`);
		expect(app.snippetOf(m('', app.expressions[community].stickers[0].id))).toBe('[sticker]');
		expect(app.snippetOf(m('word '.repeat(40))).endsWith('...')).toBe(true);
	});
});

/** The app with the emoji usable in `conversation` asked for. */
async function started() {
	const s = await start();
	const dm = s.app.dms[0].id;
	await s.app.open(dm);
	await s.app.loadUsableEmoji(dm);
	await s.app.loadUsableEmoji(s.channel);
	const other = s.app.communities[1].id;
	const foreign = s.app.expressions[other].emoji[0];
	return { ...s, dm, other, foreign };
}

describe('emoji of other communities', () => {
	it('are offered in every conversation, those of its own community first', async () => {
		const { app, community, other, channel, dm, foreign } = await started();
		const groups = app.emojiGroups(channel);
		expect(groups.length).toBeGreaterThan(1);
		expect(groups[0]).toMatchObject({ communityId: community, own: true, sendable: true });
		expect(app.emojiGroups(dm).map((g) => g.communityId)).toContain(other);
		expect(app.pickerEmoji(dm).map((e) => e.name)).toContain(foreign.name);
	});

	it('become tokens when typed, and the message carries their pictures', async () => {
		const { app, dm, foreign } = await started();
		await app.send(dm, `hi :${foreign.name}:`);
		const m = app.conversation(dm).messages.at(-1)!;
		expect(m.content).toBe(`hi <:${foreign.name}:${foreign.id}>`);
		expect(m.emojiPictures?.[foreign.id]).toBeDefined();
		expect(app.error).toBeNull();
		expect(app.emojiRef(dm, foreign.id, m.emojiPictures![foreign.id])).toMatchObject({ conversation: dm, emoji: foreign.id });
	});

	it('are loaded before sending when the conversation has not asked yet', async () => {
		const { app } = await start();
		const dm = app.dms[0].id;
		await app.open(dm);
		const foreign = app.expressions[app.communities[1].id].emoji[0];
		await app.send(dm, `:${foreign.name}:`);
		expect(app.conversation(dm).messages.at(-1)!.content).toBe(`<:${foreign.name}:${foreign.id}>`);
	});

	it('are asked about again before sending when they could not be used last time', async () => {
		const { app, backend, dm, foreign } = await started();
		(backend as MockBackend).mockNoPictures(dm);
		await app.loadUsableEmoji(dm);
		(backend as MockBackend).mockNoPictures(dm, false);
		await app.send(dm, `:${foreign.name}:`);
		expect(app.conversation(dm).messages.at(-1)!.content).toBe(`<:${foreign.name}:${foreign.id}>`);
		const asked = vi.spyOn(backend, 'usableEmoji');
		await app.send(dm, `:${foreign.name}: and :nothing:`);
		expect(asked).not.toHaveBeenCalled();
	});

	it('that cannot be sent here are offered but not used, and a sent one tells once', async () => {
		const { app, backend, dm, foreign } = await started();
		(backend as MockBackend).mockNoPictures(dm);
		await app.loadUsableEmoji(dm);
		expect(app.emojiGroups(dm).find((g) => g.emoji.some((e) => e.id === foreign.id))?.sendable).toBe(false);
		expect(app.pickerEmoji(dm).map((e) => e.id)).not.toContain(foreign.id);
		await app.send(dm, `x <:${foreign.name}:${foreign.id}>`);
		expect(app.error).toBe('An emoji was sent as text.');
		app.error = null;
		const m = app.conversation(dm).messages.at(-1)!;
		await app.react(dm, m.id, `<:${foreign.name}:${foreign.id}>`);
		expect(app.error).toBe('An emoji was sent as text.');
		app.error = null;
		await app.edit(dm, m.id, `y <:${foreign.name}:${foreign.id}>`);
		expect(app.error).toBe('An emoji was sent as text.');
	});

	it('a reaction is pressed by its tag', async () => {
		const { app, backend, dm, foreign } = await started();
		const sent = vi.spyOn(backend, 'setReaction');
		await app.send(dm, 'x');
		const m = () => app.conversation(dm).messages.at(-1)!;
		const token = `<:${foreign.name}:${foreign.id}>`;
		await app.react(dm, m().id, token);
		expect(m().reactions).toHaveLength(1);
		expect(m().reactions[0].pictures).toHaveLength(1);
		const tag = m().reactions[0].tag!;
		expect(tag).toBeTruthy();
		await app.react(dm, m().id, token, tag);
		expect(sent).toHaveBeenLastCalledWith(dm, m().id, token, false, tag);
		expect(m().reactions).toHaveLength(0);
	});

	it('show from the pictures that came along, else as text', async () => {
		const { app, backend, channel, dm } = await started();
		const got = (backend as MockBackend).mockForeignEmoji(dm);
		await new Promise((r) => setTimeout(r, 0));
		const ref = app.emojiRef(dm, 'e-far', got.emojiPictures!['e-far']);
		expect(ref).toBeDefined();
		expect(await backend.loadPicture(ref!)).not.toBeNull();
		expect(app.emojiRef(channel, 'e-far')).toBeUndefined();
		expect(app.mdContext(dm, got).emoji('e-far')).toBeDefined();
		expect(app.mdContext(dm).emoji('e-far')).toBeUndefined();
	});

	it('stickers of other communities are listed but stay there', async () => {
		const { app, community, dm, channel } = await started();
		expect(app.stickerGroups(channel)[0]).toMatchObject({ communityId: community, sendable: true });
		expect(app.stickerGroups(dm).length).toBeGreaterThan(0);
		expect(app.stickerGroups(dm).every((g) => !g.sendable)).toBe(true);
	});
});

it('emoji of communities are dimmed in a DM that is not started: its first message takes text only', async () => {
	const { app } = await start();
	const draft = DRAFT_PREFIX + 'u-nobody';
	await app.loadUsableEmoji(draft);
	expect(app.emojiGroups(draft).length).toBeGreaterThan(0);
	expect(app.emojiGroups(draft).every((g) => !g.sendable)).toBe(true);
});

describe("a choice never joins somebody else's picture", () => {
	it("a picked custom emoji that is not mine yet goes without a tag, beside theirs", async () => {
		const { app, backend, dm, foreign } = await started();
		await app.send(dm, 'x');
		const m = () => app.conversation(dm).messages.at(-1)!;
		const token = `<:${foreign.name}:${foreign.id}>`;
		const theirs = { emoji: token, userIds: [], count: 1, tag: 'mallory', me: false };
		m().reactions = [theirs];
		let during: unknown;
		const sent = vi.spyOn(backend, 'setReaction').mockImplementation(async () => ((during = JSON.parse(JSON.stringify(m().reactions))), []));
		await app.react(dm, m().id, token);
		expect(sent).toHaveBeenLastCalledWith(dm, m().id, token, true, undefined);
		expect(during).toMatchObject([{ tag: 'mallory', count: 1, me: false }, { emoji: token, userIds: [app.me!.id] }]);
		// The server gives mine a tag of its own.
		app.handleEvent({ type: 'reaction.changed', conversationId: dm, messageId: m().id, tag: 'mine', emoji: token, userId: app.me!.id, added: true, count: 1 });
		expect(m().reactions.map((r) => r.tag)).toEqual(['mallory', 'mine']);
		// Chosen again, mine is taken back.
		await app.react(dm, m().id, token);
		expect(sent).toHaveBeenLastCalledWith(dm, m().id, token, false, 'mine');
	});

	it('a Unicode emoji is still joined by the tag it has', async () => {
		const { app, backend, dm } = await started();
		await app.send(dm, 'x');
		const m = () => app.conversation(dm).messages.at(-1)!;
		m().reactions = [{ emoji: '👍', userIds: [], count: 1, tag: 'up', me: false }];
		const sent = vi.spyOn(backend, 'setReaction');
		await app.react(dm, m().id, '👍');
		expect(sent).toHaveBeenLastCalledWith(dm, m().id, '👍', true, 'up');
	});
});

describe('waiting before a message with `:name:`', () => {
	it('a time of day asks nobody', async () => {
		const { app, backend } = await start();
		const asked = vi.spyOn(backend, 'usableEmoji');
		const dm = app.dms[0].id;
		await app.open(dm);
		await app.send(dm, 'at 12:30:45');
		expect(asked).not.toHaveBeenCalled();
	});

	it('is a few seconds at most, then it goes as typed', async () => {
		const { app, backend } = await start();
		const dm = app.dms[0].id;
		await app.open(dm);
		vi.spyOn(backend, 'usableEmoji').mockReturnValue(new Promise(() => {}));
		vi.useFakeTimers();
		try {
			const sent = app.send(dm, 'a :latte:');
			await vi.advanceTimersByTimeAsync(5000);
			await sent;
		} finally {
			vi.useRealTimers();
		}
		expect(app.conversation(dm).messages.at(-1)!.content).toBe('a :latte:');
	});
});

describe('the pictures of emoji that came with messages', () => {
	it('the same picture is fetched and kept once, and a failed file does not stand for another', async () => {
		const { app, backend, dm } = await started();
		const load = vi.spyOn(backend, 'loadPicture');
		const made = vi.spyOn(URL, 'createObjectURL');
		const pic = (id: string, digest = 'mock-x') => ({ id, size: 1, animated: false, digest });
		const ref = (conversation: string, id: string, digest?: string) => app.emojiRef(conversation, 'e-x', pic(id, digest), false)!;
		const wait = () => new Promise((r) => setTimeout(r, 0));
		// A broken file of the picture: nothing.
		load.mockResolvedValueOnce(null);
		app.pictureUrl(ref(dm, 'bad'));
		await wait();
		expect(app.pictureFailed(ref(dm, 'bad'))).toBe(true);
		app.pictureUrl(ref(dm, 'good'));
		await wait();
		const url = app.pictureUrl(ref(dm, 'good'));
		expect(url).toBeTruthy();
		app.pictureUrl(ref(dm, 'again'));
		await wait();
		expect(app.pictureUrl(ref(dm, 'again'))).toBe(url);
		expect(load).toHaveBeenCalledTimes(2);
		expect(made).toHaveBeenCalledTimes(1);
	});
});
