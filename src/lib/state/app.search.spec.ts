// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The search through the messages this device has loaded (U18).

import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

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
});
