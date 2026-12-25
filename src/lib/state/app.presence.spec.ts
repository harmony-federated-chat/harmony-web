// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// One's own status (U15): member lists do not know it.

import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

/** The real backend's member lists say `offline` for everyone, this account included. */
async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const list = backend.listMembers.bind(backend);
	vi.spyOn(backend, 'listMembers').mockImplementation(async (id) => {
		const members = await list(id);
		return { ...members, users: members.users.map((u) => ({ ...u, presence: 'offline' as const })) };
	});
	const app = new AppState(backend);
	await app.init();
	return { app, backend, community: app.communities[0].id };
}

describe('the own status', () => {
	it('stays when a member list is read again', async () => {
		const { app, community } = await start();
		expect(app.me?.presence).toBe('online');
		await app.loadCommunity(community);
		expect(app.me?.presence).toBe('online');
	});

	it('stays what was chosen', async () => {
		const { app, community } = await start();
		await app.setPresence('dnd');
		await app.loadCommunity(community);
		expect(app.me?.presence).toBe('dnd');
	});

	it('follows what another device chose', async () => {
		const { app, community } = await start();
		app.handleEvent({ type: 'presence', userId: app.meId!, presence: 'idle' });
		await app.loadCommunity(community);
		expect(app.me?.presence).toBe('idle');
	});
});
