// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// One's own status (U15): member lists do not know it.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Presence } from '../backend/types';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

beforeEach(() => {
	const kept = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
		removeItem: (k: string) => void kept.delete(k)
	});
});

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

type App = Awaited<ReturnType<typeof start>>['app'];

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

const self = (app: App, presence: Presence) => app.handleEvent({ type: 'presence', userId: app.meId!, presence });
const reconnect = (app: App) => {
	app.handleEvent({ type: 'connection', connected: false });
	app.handleEvent({ type: 'connection', connected: true, resumed: true });
};

/** The choice is remembered on this device; the client library sends it on every connection. */
describe('a chosen status', () => {
	it('is shown at once after a reload, and goes with signing out', async () => {
		const { app, backend } = await start();
		await app.setPresence('offline');
		const again = new AppState((await start()).backend);
		await again.init();
		expect(again.me?.presence).toBe('offline');
		await again.logout();
		const after = new AppState(new MockBackend({ latencyMs: 0, simulate: false }));
		await after.init();
		expect(after.me?.presence).toBe('online');
	});

	it('is not replaced by what is said about this account', async () => {
		const { app, backend } = await start();
		await app.setPresence('offline');
		self(app, 'online');
		const again = new AppState((await start()).backend);
		await again.init();
		expect(again.me?.presence).toBe('offline');
	});

	it('is not sent again by the app, which the library does, like the focus', async () => {
		const { app, backend } = await start();
		await app.setPresence('dnd');
		const sent = vi.spyOn(backend, 'setPresence');
		const focused = vi.spyOn(backend, 'focus');
		reconnect(app);
		app.handleEvent({ type: 'connection', connected: true, resumed: false, host: 'b.example', home: false });
		expect(sent).not.toHaveBeenCalled();
		expect(focused).not.toHaveBeenCalled();
	});

	// The server says `offline` also when this device's own connection ends.
	it('is not made invisible by the news of its own break', async () => {
		const { app } = await start();
		for (const chosen of ['online', 'dnd'] as const) {
			await app.setPresence(chosen);
			app.handleEvent({ type: 'connection', connected: false });
			self(app, 'offline');
			app.handleEvent({ type: 'connection', connected: true, resumed: true });
			self(app, 'offline');
			expect(app.me?.presence).toBe(chosen);
		}
	});

	// Invisible here, but another device is not: that is what others see.
	it('shows that another device is online', async () => {
		const { app } = await start();
		await app.setPresence('offline');
		self(app, 'online');
		expect(app.me?.presence).toBe('online');
		// The list still says what this device chose, so that each choice can be picked.
		expect(app.ownChoice).toBe('offline');
		await app.setPresence('online');
		expect(app.ownChoice).toBe('online');
		await app.setPresence('offline');
		self(app, 'offline');
		expect(app.me?.presence).toBe('offline');
	});
});
