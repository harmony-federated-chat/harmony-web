// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Display names from profiles, in the app state: precedence community nick > profile > local part.
import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import type { User } from '../backend/types';
import { AppState } from './app.svelte';

class NamedBackend extends MockBackend {
	asked: string[] = [];
	names: Record<string, string> = { 'ghost@far.example': 'Ghost Rider' };
	async displayNameOf(fid: string): Promise<string | null> {
		this.asked.push(fid);
		return this.names[fid] ?? null;
	}
}

async function start() {
	const backend = new NamedBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	return { app, backend };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const person = (id: string, extra: Partial<User> = {}): User => ({ id, handle: id, displayName: id.split('@')[0], presence: 'offline', ...extra });

describe('display names from profiles', () => {
	it('a person known by address gets their profile name when it arrives', async () => {
		const { app } = await start();
		app.adopt(person('ghost@far.example'));
		expect(app.userName('ghost@far.example')).toBe('ghost');
		await tick();
		expect(app.userName('ghost@far.example')).toBe('Ghost Rider');
		expect(app.shownIn(null, 'ghost@far.example').name).toBe('Ghost Rider');
	});

	it('a community nick wins over the profile name, also after the roster loads again', async () => {
		const { app, backend } = await start();
		backend.names['nick@far.example'] = 'Profile Name';
		app.adopt(person('nick@far.example', { displayName: 'Nicky', named: true }));
		await tick();
		expect(app.userName('nick@far.example')).toBe('Nicky');
		app.adopt(person('ghost@far.example'));
		await tick();
		app.adopt(person('ghost@far.example'));
		expect(app.userName('ghost@far.example')).toBe('Ghost Rider');
	});

	it('each person is asked once; a missing profile leaves the local part', async () => {
		const { app, backend } = await start();
		const before = backend.asked.length;
		app.adopt(person('nobody@far.example'));
		app.adopt(person('nobody@far.example'));
		await tick();
		expect(backend.asked.length - before).toBe(1);
		expect(app.userName('nobody@far.example')).toBe('nobody');
	});

	it('an author who is not in any list is named from the profile too', async () => {
		const { app } = await start();
		app.learnAuthors([{ authorId: 'ghost@far.example' }]);
		await tick();
		expect(app.users['ghost@far.example']?.displayName).toBe('Ghost Rider');
	});
});

describe('message requests', () => {
	it('a request goes when its conversation is opened another way', async () => {
		const { app, backend } = await start();
		const emit = (e: unknown) => (backend as unknown as { emit(e: unknown): void }).emit(e);
		const request = (id: string, conversationId: string) => ({ id, from: 'eve@e.test', conversationId, name: 'Eve', ignored: false, createdAt: 0 });
		app.dmRequests = [request('r1', 'dm-new'), request('r2', 'dm-other')];
		// A reading of the inbox followed the item: the client opens the DM and deletes it.
		emit({ type: 'conversation.created', conversation: { id: 'dm-new', kind: 'dm', memberIds: [app.me!.id] } });
		expect(app.dmRequests.map((r) => r.id)).toEqual(['r2']);
	});
});

describe("a webhook's name", () => {
	it('is marked where only the name is shown', async () => {
		const { app } = await start();
		const message = { id: 'm', conversationId: 'c', authorId: 'webhook:1', webhook: 'Alice', content: '', createdAt: 0 };
		expect(app.writerName(message as never)).toBe('Alice (webhook)');
	});
});
