// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Links to channels (`#name`) when sending, editing and reading.
import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	const channel = app.structure[c.id].channels[0].id;
	await app.open(channel);
	await backend.createChannel(c.id, 'twin', null);
	await backend.createChannel(c.id, 'twin', null);
	await app.loadCommunity(c.id);
	// A host's ids are letters and digits (the parser takes no others); the mock's are not.
	app.structure[c.id].channels.filter((ch) => ch.name === 'twin').forEach((ch, i) => (ch.id = `twin${i}`));
	const [first, second] = app.channelRefs(channel).filter((r) => r.name === 'twin');
	const last = () => app.conversation(channel).messages.at(-1)!;
	return { app, c, channel, first, second, last };
}

describe('channel links', () => {
	it('offers the channels of the community in the order of the list, none in a DM', async () => {
		const { app, c, channel } = await start();
		const listed = [...app.manage.groups(c.id).flatMap((g) => g.channels), ...(app.voice.supported ? (app.structure[c.id].voice ?? []) : [])];
		expect(app.channelRefs(channel).map((r) => r.id)).toEqual(listed.map((r) => r.id));
		expect(app.channelRefs(app.dms[0].id)).toEqual([]);
	});

	it('sends #name as a link, to the picked one of two, once', async () => {
		const { app, channel, first, second, last } = await start();
		await app.send(channel, 'to #twin');
		expect(last().content).toBe(`to <#${first.id}>`);
		app.pickChannel(channel, 'twin', second.id);
		await app.send(channel, 'to #twin');
		expect(last().content).toBe(`to <#${second.id}>`);
		await app.send(channel, 'to #twin');
		expect(last().content).toBe(`to <#${first.id}>`);
	});

	it('editing shows #name and keeps the link; previews name it', async () => {
		const { app, channel, second, last } = await start();
		app.pickChannel(channel, 'twin', second.id);
		await app.send(channel, 'to #twin');
		const sent = last();
		const shown = app.mentionText(sent.content, channel);
		expect(shown).toBe('to #twin');
		await app.edit(channel, sent.id, `${shown}!`);
		expect(last().content).toBe(`to <#${second.id}>!`);
		expect(app.textOf(last())).toBe('to #twin!');
		expect(app.textOf({ ...last(), content: 'x <#gone>' })).toBe('x #unknown');
		expect(app.mdContext(channel).channelName('gone')).toBeUndefined();
	});

	/** What the composer does with its field: each new value is told, the cursor at `cursor`. */
	function field(app: AppState, channel: string) {
		let value = '';
		return {
			type(next: string, cursor = next.length) {
				value = next;
				app.syncPicks(channel, value, cursor);
			},
			/** Writes `#name ` at the end, chosen from the suggestions. */
			pick(name: string, id: string) {
				app.pickChannel(channel, name, id, value);
				this.type(`${value}#${name} `);
			}
		};
	}

	it('forgets an erased pick, and all of an emptied field', async () => {
		const { app, channel, first, second, last } = await start();
		const f = field(app, channel);
		f.type('see ');
		f.pick('twin', second.id);
		f.type('see ');
		f.pick('twin', first.id);
		await app.send(channel, 'see #twin ');
		expect(last().content).toBe(`see <#${first.id}>`);
		f.type('');
		f.pick('twin', second.id);
		f.type('');
		f.type('#twin');
		await app.send(channel, '#twin');
		expect(last().content).toBe(`<#${first.id}>`);
	});

	it('leaves the later links where they led when one is added in front', async () => {
		const { app, channel, first, second, last } = await start();
		app.pickChannel(channel, 'twin', second.id, '#twin ');
		app.pickChannel(channel, 'twin', first.id, '', ' #twin #twin ');
		await app.send(channel, '#twin #twin #twin');
		expect(last().content).toBe(`<#${first.id}> <#${first.id}> <#${second.id}>`);
		app.startEdit('k', `<#${second.id}> <#${second.id}>`, channel);
		let text = app.edits.k.draft;
		for (let i = 0; i < '#twin '.length; i++) {
			text = text.slice(0, i) + '#twin '[i] + text.slice(i);
			app.typeEdit('k', channel, text, i + 1);
		}
		await app.edit(channel, last().id, text, app.edits.k.picks);
		expect(last().content).toBe(`<#${first.id}> <#${second.id}> <#${second.id}>`);
	});

	it('keeps the second link where it led when the first is deleted', async () => {
		const { app, channel, first, second, last } = await start();
		const f = field(app, channel);
		f.pick('twin', first.id);
		f.pick('twin', second.id);
		f.type('#twin ', 0);
		await app.send(channel, '#twin ');
		expect(last().content).toBe(`<#${second.id}>`);
	});

	it('edits with the picks of the message, which lose the deleted link', async () => {
		const { app, channel, first, second, last } = await start();
		app.pickChannel(channel, 'twin', first.id);
		app.pickChannel(channel, 'twin', second.id, '#twin ');
		await app.send(channel, '#twin and #twin');
		const sent = last();
		app.startEdit('k', sent.content, channel);
		expect(app.edits.k.draft).toBe('#twin and #twin');
		app.typeEdit('k', channel, '#twin', 0);
		await app.edit(channel, sent.id, app.edits.k.draft, app.edits.k.picks);
		expect(last().content).toBe(`<#${second.id}>`);
		app.startEdit('k', last().content, channel);
		app.typeEdit('k', channel, '', 0);
		app.typeEdit('k', channel, '#twin', 5);
		await app.edit(channel, sent.id, app.edits.k.draft, app.edits.k.picks);
		expect(last().content).toBe(`<#${first.id}>`);
	});

	it('leaves a link raw in an edit if #name would not lead back to it', async () => {
		const { app, channel, second } = await start();
		const id = `<#${second.id}>`;
		app.structure[app.communities[1].id].channels[0].id = 'elsewhere';
		expect(app.mentionText(`${id} <#elsewhere> **${id}** x${id} ${id}s`, channel)).toBe(`#twin <#elsewhere> **${id}** x${id} ${id}s`);
		expect(app.mentionText(id, app.dms[0].id)).toBe(id);
	});

	it('closes a profile when a link in it is followed', async () => {
		const { app, channel } = await start();
		app.openProfile(app.meId!);
		app.openChannel(channel);
		expect(app.profileOpen).toBeNull();
	});

	it('tells voice channels and same-named ones apart in the suggestions', async () => {
		const { app, c, channel, first } = await start();
		const refs = app.channelRefs(channel);
		expect(refs.find((r) => r.id === first.id)?.category).toBeDefined();
		expect(refs.find((r) => r.id === channel)?.category).toBeUndefined();
		const rooms = (app.voice.supported && app.structure[c.id].voice) || [];
		expect(refs.filter((r) => r.voice).map((r) => r.id)).toEqual(rooms.map((r) => r.id));
	});
});
