// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The start: the app's frame shows once the person is known, and the lists fill in.

import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

const tick = () => new Promise((r) => setTimeout(r, 10));

/** Holds every call of a backend method until `open`. */
function hold(backend: MockBackend, name: 'listCommunities' | 'listMembers' | 'loadRail' | 'getReadStates') {
	let open!: () => void;
	const gate = new Promise<void>((r) => (open = r));
	const real = (backend[name] as (...a: unknown[]) => Promise<unknown>).bind(backend);
	const spy = vi.spyOn(backend, name).mockImplementation((async (...a: unknown[]) => {
		await gate;
		return real(...a);
	}) as never);
	return { open, spy };
}

const fresh = () => {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	return { backend, app: new AppState(backend) };
};

describe('at the start', () => {
	it('is ready as soon as the person is known, and nothing is called empty or missing meanwhile', async () => {
		const { backend, app } = fresh();
		const lists = hold(backend, 'listCommunities');
		const started = app.init();
		await tick();
		expect(app.ready).toBe(true);
		expect(app.me).not.toBeNull();
		expect(app.filling).toBe(true);
		expect(app.empty).toBe(false);
		expect(app.arriving('anything')).toBe(true);
		lists.open();
		await started;
		expect(app.filling).toBe(false);
		expect(app.communities.length).toBeGreaterThan(0);
		expect(app.arriving('anything')).toBe(false);
	});

	it('takes a community as arrived once its channels and members are there', async () => {
		const { backend, app } = fresh();
		const members = hold(backend, 'listMembers');
		const started = app.init();
		await tick();
		const [c] = app.communities;
		expect(app.structure[c.id]).toBeDefined();
		expect(app.arriving(c.id)).toBe(true);
		members.open();
		await started;
		expect(app.arriving(c.id)).toBe(false);
	});

	it('loads the communities without waiting for the settings, and has the direct messages before', async () => {
		const { backend, app } = fresh();
		const rail = hold(backend, 'loadRail');
		const started = app.init();
		await tick();
		expect(app.dms.length).toBeGreaterThan(0);
		expect(app.structure[app.communities[0].id]).toBeDefined();
		rail.open();
		await started;
	});

	it('applies what arrives while the lists load after them', async () => {
		const { backend, app } = fresh();
		const reads = hold(backend, 'getReadStates');
		const started = app.init();
		await tick();
		const dm = (await backend.listDirectConversations()).conversations[0];
		backend['emit']({ type: 'conversation.created', conversation: { ...dm, id: 'dm-meanwhile' } });
		reads.open();
		await started;
		expect(app.dm('dm-meanwhile')).toBeDefined();
	});
});
