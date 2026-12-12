// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Custom emoji, stickers and the emoji picker in the app state (desktop `expressions.rs`,
// `state_tests.rs`).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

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
		expect(app.customEmoji(channel, party.id)).toEqual(party);
		expect(app.pickerEmoji(channel)).toContain(party);
		expect(app.pickerStickers(channel).length).toBeGreaterThan(0);
		const dm = app.dms[0].id;
		expect(app.pickerEmoji(dm)).toEqual([]);
		expect(app.pickerStickers(dm)).toEqual([]);
		expect(app.customEmoji(dm, party.id)).toBeUndefined();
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
