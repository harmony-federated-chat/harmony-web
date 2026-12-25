// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The search through the messages this device has loaded (U18).

import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

const backend = (app: AppState) => app['backend'] as MockBackend;

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	const channel = app.structure[c.id].channels[0];
	const other = [...backend['users'].keys()].find((id) => id !== app.meId)!;
	backend['append'](channel.id, other, 'Sult og tørst', {});
	await app.open(channel.id);
	return { app, community: c, channel, other };
}

describe('messages in the search', () => {
	it('are found by their text, with where they are', async () => {
		const { app, community, channel } = await start();
		expect(app.nav.messages('SULT')).toMatchObject([{ conversationId: channel.id, label: `#${channel.name}, ${community.name}`, text: 'Sult og tørst' }]);
		expect(app.nav.messages('  ')).toEqual([]);
	});

	it('are found in the chat of a voice channel too', async () => {
		const { app, community, channel } = await start();
		const s = app.structure[community.id];
		app.structure[community.id] = { ...s, channels: s.channels.filter((c) => c.id !== channel.id), voice: [channel] };
		expect(app.nav.messages('sult').map((h) => h.label)).toEqual([`#${channel.name}, ${community.name}`]);
	});

	it('leave out those of blocked people', async () => {
		const { app, other } = await start();
		await app.block(other);
		expect(app.nav.messages('sult')).toEqual([]);
	});

	it('are gone to when picked', async () => {
		const { app, channel } = await start();
		const [hit] = app.nav.messages('sult');
		app.nav.pickMessage(hit);
		expect(app.nav.jumping).toEqual({ conversationId: channel.id, messageId: hit.message.id });
	});

	it('are gone to in a thread, also in a thread lane that is folded', async () => {
		const { app, channel, other } = await start();
		const thread = backend(app)['addThread'](channel.id, 'Sides', backend(app)['append'](channel.id, other, 'first', {}).id);
		backend(app)['append'](thread.id, other, 'mere sult', {});
		await app.threads.load(channel.id, true);
		await app.open(thread.id, true);
		app.lanes.width = 2400;
		const went: string[] = [];
		app.lanes.navigate = (p) => void went.push(p);
		app.lanes.enter({ community: app.communityOf(channel.id)!, channel: channel.id }, thread.id);
		app.lanes.open('threads');
		app.lanes.collapse('threads');
		const [hit] = app.nav.messages('mere sult');
		app.nav.pickMessage(hit);
		expect(app.lanes.shown('threads')).toBe(true);
		expect(went.at(-1)).toContain(`thread=${thread.id}`);
		expect(app.nav.jumping?.conversationId).toBe(thread.id);
	});

	it('leave out a thread whose channel is gone', async () => {
		const { app, community, channel, other } = await start();
		const thread = backend(app)['addThread'](channel.id, 'Sides', backend(app)['append'](channel.id, other, 'first', {}).id);
		backend(app)['append'](thread.id, other, 'mere sult', {});
		await app.threads.load(channel.id, true);
		await app.open(thread.id, true);
		expect(app.nav.messages('mere')).toHaveLength(1);
		const s = app.structure[community.id];
		app.structure[community.id] = { ...s, channels: s.channels.filter((c) => c.id !== channel.id) };
		expect(app.nav.messages('mere')).toEqual([]);
	});

	it('are gone to in a DM, which opens beside the channel', async () => {
		const { app, community, channel, other } = await start();
		const dm = app.dms[0];
		backend(app)['append'](dm.id, other, 'sult hjemme', {});
		await app.open(dm.id, true);
		app.lanes.width = 2400;
		app.lanes.enter({ community: community.id, channel: channel.id });
		const hit = app.nav.messages('hjemme')[0];
		app.nav.pickMessage(hit);
		expect(app.lanes.extras.list.map((x) => x.place.channel)).toEqual([dm.id]);
		// Nothing moved the main chat, so the jump still waits for the lane.
		expect(app.nav.jumping?.conversationId).toBe(dm.id);
	});

	it('are given up when the main chat goes elsewhere', async () => {
		const { app, community, channel } = await start();
		const [, second] = app.structure[community.id].channels;
		const path = (id: string) => `/channels/${community.id}/${id}`;
		app.nav.landed(path(second.id));
		const [hit] = app.nav.messages('sult');
		app.nav.pickMessage(hit);
		app.nav.landed(path(channel.id));
		expect(app.nav.jumping?.conversationId).toBe(channel.id);
		// The same chat again (a thread opened or closed beside it) keeps it.
		app.nav.landed(`${path(channel.id)}?thread=t1`);
		expect(app.nav.jumping).not.toBeNull();
		app.nav.landed(path(second.id));
		expect(app.nav.jumping).toBeNull();
	});

	it('name the writer as the message there does, and everyone mentioned', async () => {
		const { app, community, channel, other } = await start();
		const member = app.roster[community.id].members.find((m) => m.userId === other)!;
		member.persona = { id: 'p1', displayName: 'Fox' };
		const [hit] = app.nav.messages('sult');
		expect(app.hitName(hit.conversationId, hit.message)).toBe('Fox');
		expect(app.hitName(hit.conversationId, { ...hit.message, webhook: 'Ada' })).toBe('Ada (webhook)');
		// Someone not loaded is named as the message names them, not by the whole address.
		expect(app.textOf({ ...hit.message, content: 'hei <@kari@b.example>' })).toBe('hei @kari');
	});
});
