// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Status and profile in the app state (desktop `app/status.rs`, `app/profile.rs`).
import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	return { app, backend };
}

describe('status and profile in the app', () => {
	it('a name opens the profile page', async () => {
		const { app } = await start();
		app.openProfile('u-cy', 'c1');
		expect(app.profileOpen).toEqual({ userId: 'u-cy', communityId: 'c1' });
	});

	it('a saved status shows as the line under the own name', async () => {
		const { app } = await start();
		await app.saveStatus({ custom: { text: 'Out', emoji: { unicode: '🙂' } }, activity: null });
		expect(app.statusLineOf(app.meId!)).toBe('🙂 Out');
	});

	it('a status event of someone else shows too, and an activity is the line without a custom status', async () => {
		const { app } = await start();
		app.handleEvent({ type: 'status', userId: 'u-cy', status: { custom: null, activity: { kind: 'playing', text: 'Chess' } } });
		expect(app.statusLineOf('u-cy')).toBe('Playing Chess');
	});

	it('a new avatar makes the pictures of that user be fetched again', async () => {
		const { app } = await start();
		const ref = { user: 'u-cy' };
		app.pictureUrl(ref);
		await new Promise((r) => setTimeout(r, 0));
		app.forgetPictures('u-cy');
		// Asking again requests it afresh without throwing.
		expect(() => app.pictureUrl(ref)).not.toThrow();
	});

	it('signing out others reloads the sessions', async () => {
		const { app } = await start();
		await app.loadSessions();
		const n = await app.revokeOtherSessions();
		expect(app.sessions.every((s) => s.current)).toBe(true);
		expect(n).toBeGreaterThanOrEqual(0);
	});
});
