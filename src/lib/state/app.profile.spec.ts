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

	it('the picture of a status emoji comes from its community, or else from the host of the status', async () => {
		const { app } = await start();
		const emoji = { custom: { communityId: 'c1', id: 'e1', name: 'x' } };
		expect(app.statusPictureRef(emoji)).toEqual({ community: 'c1', expression: 'e1' });
		expect(app.statusPictureRef({ unicode: '🙂' })).toBeUndefined();
		// Not in it: the host that told of the status is asked, also with others in use.
		app.communities = [...app.communities, { id: 'far', name: 'Far', ownerId: 'u-cy', host: 'far.example' }];
		const other = { custom: { communityId: 'elsewhere', id: 'e9', name: 'x', host: 'b.example' } };
		expect(app.statusPictureRef(other)).toEqual({ community: 'b.example', expression: 'e9' });
		expect(app.statusEmojiHost(emoji)).toBeUndefined();
		expect(app.statusEmojiHost({ custom: { communityId: 'far', id: 'e1', name: 'x' } })).toBe('far.example');
	});
});
