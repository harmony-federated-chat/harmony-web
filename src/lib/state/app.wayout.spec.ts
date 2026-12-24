// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Leaving, blocking and being removed, in the app state.
import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	return { app, backend, c: app.communities[0] };
}

describe('the ways out in the app', () => {
	it('leaving the shown community goes home without a notice', async () => {
		const { app, backend, c } = await start();
		const left = vi.spyOn(backend, 'leaveCommunity');
		app.shownCommunity = c.id;
		await app.leaveCommunity(c.id);
		expect(left).toHaveBeenCalledWith(c.id);
		expect(app.communities.some((x) => x.id === c.id)).toBe(false);
		expect(app.goHome).toBe(1);
		expect(app.error).toBeNull();
	});

	it('a kick from the shown community goes home and says so', async () => {
		const { app, c } = await start();
		app.shownCommunity = c.id;
		app.handleEvent({ type: 'community.removed', communityId: c.id, reason: 'kicked' });
		expect(app.error).toBe(`You were removed from ${c.name}`);
		expect(app.goHome).toBe(1);
	});

	it('a ban says banned', async () => {
		const { app, c } = await start();
		app.shownCommunity = c.id;
		app.handleEvent({ type: 'community.removed', communityId: c.id, reason: 'banned' });
		expect(app.error).toBe(`You were banned from ${c.name}`);
	});

	it('having left on another device says nothing', async () => {
		const { app, c } = await start();
		app.shownCommunity = c.id;
		app.handleEvent({ type: 'community.removed', communityId: c.id, reason: 'left' });
		expect(app.error).toBeNull();
		expect(app.goHome).toBe(1);
	});

	it('a community that is not on the screen is only taken off the list', async () => {
		const { app, c } = await start();
		app.handleEvent({ type: 'community.removed', communityId: c.id, reason: 'kicked' });
		expect(app.goHome).toBe(0);
		expect(app.error).toBeNull();
	});

	it('blocking asks first, then lists the person until unblocked', async () => {
		const { app, backend } = await start();
		const block = vi.spyOn(backend, 'block');
		app.askBlock('u-cy');
		expect(app.blockAsk).toBe('u-cy');
		expect(block).not.toHaveBeenCalled();
		await app.block('u-cy');
		expect(app.blockAsk).toBeNull();
		expect(app.isBlocked('u-cy')).toBe(true);
		await app.loadBlocks();
		expect(app.blocked).toEqual(['u-cy']);
		await app.unblock('u-cy');
		expect(app.isBlocked('u-cy')).toBe(false);
	});

	it('a block that fails says why and changes nothing', async () => {
		const { app, backend } = await start();
		vi.spyOn(backend, 'block').mockRejectedValueOnce(new Error('The server did not answer.'));
		await app.block('u-cy');
		expect(app.error).toBe('The server did not answer.');
		expect(app.isBlocked('u-cy')).toBe(false);
	});

	it('does not know the risk of logging out when the server does not answer', async () => {
		const { app, backend } = await start();
		vi.spyOn(backend, 'otherApprovedDevices').mockRejectedValue(new Error('no'));
		vi.spyOn(backend, 'backupStatus').mockRejectedValue(new Error('no'));
		expect(await app.logoutRisk()).toBe('unknown');
	});
});
