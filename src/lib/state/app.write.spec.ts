// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// "Write to somebody" in the app state: who was not asked, and an attempt the dialog dropped.
import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import type { DirectConversation, Id } from '../backend/types';
import { AppState } from './app.svelte';

const BOB = 'bob@b.example';
const EVE = 'eve@b.example';

class GroupBackend extends MockBackend {
	asked: Id[] = [];
	fail = false;
	made: Partial<DirectConversation> = { notAsked: [EVE] };
	async openDirectConversationAs(): Promise<DirectConversation> {
		return { id: 'g9', kind: 'group', memberIds: ['u-me', BOB, EVE], lastMessageAt: 1, pending: [BOB, EVE], ...this.made };
	}
	async askAgain(_: Id, userId: Id): Promise<void> {
		if (this.fail) throw new Error('no');
		this.asked.push(userId);
	}
}

async function start() {
	const backend = new GroupBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const choose = vi.spyOn(app.personas, 'ask').mockResolvedValue({ persona: null });
	return { app, backend, choose };
}

describe('somebody of a new group who was not asked', () => {
	it('is named as not asked, not as seeing a request, until asked again', async () => {
		const { app, backend } = await start();
		await app.writeChoosing([BOB, EVE]);
		expect(app.requestNoteOf('g9')).toBe('bob sees this as a request until they accept');
		expect(app.notAskedOf('g9')).toBe('eve has not been asked yet');
		backend.fail = true;
		await app.askAgain('g9');
		expect(app.notAskedOf('g9')).toBe('eve has not been asked yet');
		expect(app.error).toBe('Could not send a message request to eve.');
		backend.fail = false;
		await app.askAgain('g9');
		expect(backend.asked).toEqual([EVE]);
		expect(app.notAskedOf('g9')).toBeNull();
		expect(app.requestNoteOf('g9')).toBe('bob and eve see this as a request until they accept');
	});
});

describe('an attempt the dialog dropped', () => {
	it('starts nothing when it was closed during the persona question', async () => {
		const { app, backend } = await start();
		const open = vi.spyOn(backend, 'openDirectConversationAs');
		const starting = vi.fn();
		expect(await app.writeChoosing([BOB], undefined, { wanted: () => false, starting })).toBeUndefined();
		expect(open).not.toHaveBeenCalled();
		expect(starting).not.toHaveBeenCalled();
	});

	it('shows nothing when it was closed while the conversation was made', async () => {
		const { app, backend } = await start();
		let wanted = true;
		backend.made = { request: true };
		vi.spyOn(app.prefs, 'openRequests');
		const starting = vi.fn(() => (wanted = false));
		app.writing = '';
		expect(await app.writeChoosing([BOB], undefined, { wanted: () => wanted, starting })).toBeUndefined();
		expect(starting).toHaveBeenCalled();
		expect(app.prefs.openRequests).not.toHaveBeenCalled();
		expect(app.writing).toBe('');
	});

	it('still lists a group that was made', async () => {
		const { app } = await start();
		let wanted = true;
		expect(await app.writeChoosing([BOB, EVE], undefined, { wanted: () => wanted, starting: () => (wanted = false) })).toBeUndefined();
		expect(app.dm('g9')).toBeDefined();
		expect(app.error).toBeFalsy();
	});
});
