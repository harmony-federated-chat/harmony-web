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

	it('stays as before when the status is not taken', async () => {
		const { app, backend } = await start();
		await app.setPresence('idle');
		vi.spyOn(backend, 'setPresence').mockRejectedValue(new Error('unknown status'));
		await app.setPresence('dnd');
		expect(app.me?.presence).toBe('idle');
		expect(app.error).toBe('unknown status');
	});
});

/** A new connection is registered as online, and the account's own devices are told so. */
describe('a chosen status and a new connection', () => {
	type App = Awaited<ReturnType<typeof start>>['app'];
	const self = (app: App, presence: 'online' | 'idle' | 'dnd' | 'offline') => app.handleEvent({ type: 'presence', userId: app.meId!, presence });
	const reconnect = (app: App) => {
		app.handleEvent({ type: 'connection', connected: false });
		app.handleEvent({ type: 'connection', connected: true, resumed: true });
	};

	it('sends it again, and the online that the connection causes changes nothing', async () => {
		const { app, backend } = await start();
		await app.setPresence('dnd');
		const sent = vi.spyOn(backend, 'setPresence').mockResolvedValue();
		reconnect(app);
		expect(sent).toHaveBeenCalledWith('dnd');
		self(app, 'online');
		expect(app.me?.presence).toBe('dnd');
	});

	it('sends it to another server that connects for the first time', async () => {
		const { app, backend } = await start();
		await app.setPresence('offline');
		const sent = vi.spyOn(backend, 'setPresence').mockResolvedValue();
		app.handleEvent({ type: 'connection', connected: true, resumed: false, host: 'b.example', home: false });
		expect(sent).toHaveBeenCalledWith('offline');
		self(app, 'online');
		expect(app.me?.presence).toBe('offline');
	});

	it('sends nothing when online was chosen', async () => {
		const { app, backend } = await start();
		const sent = vi.spyOn(backend, 'setPresence');
		reconnect(app);
		await app.setPresence('online');
		sent.mockClear();
		reconnect(app);
		expect(sent).not.toHaveBeenCalled();
	});

	// The server keeps a status for each device and says the most active one. What it says is
	// therefore no choice: `offline` is also what it says when this device's own connection ends.
	it('is not made invisible by the news of its own break', async () => {
		const { app, backend } = await start();
		for (const chosen of ['online', 'dnd'] as const) {
			await app.setPresence(chosen);
			const sent = vi.spyOn(backend, 'setPresence').mockResolvedValue();
			app.handleEvent({ type: 'connection', connected: false });
			self(app, 'offline'); // Kept by the server and read after the break, before or
			app.handleEvent({ type: 'connection', connected: true, resumed: true });
			self(app, 'offline'); // after the connection is known.
			self(app, 'online');
			if (chosen === 'dnd') self(app, 'dnd');
			expect(app.me?.presence).toBe(chosen);
			reconnect(app);
			expect(sent).not.toHaveBeenCalledWith('offline');
			sent.mockRestore();
		}
	});

	it('keeps its own choice when another device chooses', async () => {
		const { app, backend } = await start();
		await app.setPresence('dnd');
		self(app, 'idle');
		const sent = vi.spyOn(backend, 'setPresence').mockResolvedValue();
		reconnect(app);
		expect(sent).toHaveBeenCalledWith('dnd');
	});

	// Another device that connects cannot be told from one that chose online, so the choice made
	// here is not given up for it.
	it('shows that another device is online without giving up its own choice', async () => {
		const { app, backend } = await start();
		await app.setPresence('offline');
		self(app, 'online');
		expect(app.me?.presence).toBe('online');
		const sent = vi.spyOn(backend, 'setPresence').mockResolvedValue();
		reconnect(app);
		expect(sent).toHaveBeenCalledWith('offline');
	});

	it('listens to online again once the server has said the choice back', async () => {
		const { app, backend } = await start();
		await app.setPresence('dnd');
		vi.spyOn(backend, 'setPresence').mockResolvedValue();
		reconnect(app);
		self(app, 'dnd');
		self(app, 'online');
		expect(app.me?.presence).toBe('online');
	});
});
