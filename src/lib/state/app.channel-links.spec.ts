// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Links to channels (`#name`) when sending, editing and reading.
import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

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
});
