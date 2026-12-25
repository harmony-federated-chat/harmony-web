// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Personas in the app state (desktop `app/profile.rs` `persona_tests`, `app/dialogs.rs`).
import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import type { Message } from '../backend/types';
import { AppState } from './app.svelte';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	return { app, backend };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('choosing a persona', () => {
	it('without personas nothing is asked: the account is used', async () => {
		const { app } = await start();
		expect(await app.personas.ask({ kind: 'join', code: 'x' })).toEqual({ persona: null });
		expect(app.personas.choice).toBeNull();
	});

	it('with personas the choice opens with the account selected, and confirming picks the persona', async () => {
		const { app, backend } = await start();
		await backend.createPersona('work', 'Work Mira');
		const asked = app.personas.ask({ kind: 'join', code: 'x' });
		await tick();
		expect(app.personas.choice?.selected).toBeNull();
		app.personas.pick('work');
		app.personas.confirm();
		expect(await asked).toEqual({ persona: 'work' });
		expect(app.personas.choice).toBeNull();
	});

	it('closing the choice cancels', async () => {
		const { app, backend } = await start();
		await backend.createPersona('work', '');
		const asked = app.personas.ask({ kind: 'dm', users: ['u-ada'] });
		await tick();
		app.personas.cancel();
		expect(await asked).toBeUndefined();
	});

	it('"Show as" without personas is a note, not a dialog', async () => {
		const { app } = await start();
		expect(await app.personas.ask({ kind: 'community', id: 'c1' })).toBeUndefined();
		expect(app.personas.choice).toBeNull();
		expect(app.error).toMatch(/no personas yet/);
	});
});

describe('personas shown in places', () => {
	it('a community shows the persona name, and deleting it in use shows the account again', async () => {
		const { app, backend } = await start();
		await backend.createPersona('work', 'Work Mira');
		const cid = app.communities[0].id;
		const me = app.meId!;
		expect(app.shownIn(cid, me).name).toBe('Mira Voss');
		await app.setCommunityPersona(cid, 'work');
		expect(app.shownIn(cid, me).name).toBe('Work Mira');
		expect(app.roster[cid].myPersona).toBe('work');
		// Deleting it while it is in use.
		await app.personas.remove('work');
		expect(app.shownIn(cid, me).name).toBe('Mira Voss');
		expect(app.roster[cid].myPersona).toBeUndefined();
	});

	it('a DM shows the persona, and the choice still opens when only a deleted one is shown', async () => {
		const { app, backend } = await start();
		await backend.createPersona('work', 'Work Mira');
		await app.setDmPersona('dm-ada', 'work');
		expect(app.shownIn('dm-ada', app.meId!).name).toBe('Work Mira');
		expect(app.dm('dm-ada')?.myPersona).toBe('work');
		// A persona deleted elsewhere: the place still shows it.
		await backend.deletePersona('work');
		app.dms = app.dms.map((d) => (d.id === 'dm-ada' ? { ...d, myPersona: 'work' } : d));
		const asked = app.personas.ask({ kind: 'dmShown', id: 'dm-ada' });
		await tick();
		expect(app.personas.choice?.selected).toBe('work');
		app.personas.pick(null);
		app.personas.confirm();
		expect(await asked).toEqual({ persona: null });
	});

	it('joining, creating and messaging carry the chosen persona', async () => {
		const { app, backend } = await start();
		await backend.createPersona('work', 'Work Mira');
		const made = app.createCommunityChoosing('Side', null);
		await tick();
		app.personas.pick('work');
		app.personas.confirm();
		const c = await made;
		expect(app.shownIn(c!.id, app.meId!).name).toBe('Work Mira');
	});
});

describe('the persona list', () => {
	it('creates (secret shown once), edits and deletes', async () => {
		const { app } = await start();
		const secret = await app.personas.create(' Work ', 'Work Mira');
		expect(secret).toBe('secret-work');
		expect(app.personas.list?.map((p) => p.pid)).toEqual(['work']);
		await app.personas.edit('work', 'Mira W', 'bio');
		expect(app.personas.list?.[0]).toMatchObject({ pid: 'work', displayName: 'Mira W', bio: 'bio' });
		await app.personas.remove('work');
		expect(app.personas.list).toEqual([]);
	});

	it('a bad ID is refused before asking the server', async () => {
		const { app } = await start();
		await expect(app.personas.create('root', '')).rejects.toThrow(/not root/);
	});

	it('renewal runs at the start and again on the timer', async () => {
		const { app, backend } = await start();
		// Signing in started it already.
		expect(backend.renewed).toBe(1);
		app.personas.startRenewal(5);
		await new Promise((r) => setTimeout(r, 30));
		app.personas.stopRenewal();
		expect(backend.renewed).toBeGreaterThanOrEqual(3);
	});
});

describe('a draft DM started as a persona', () => {
	it('the first message carries the persona itself: no second call that could be lost or late', async () => {
		const { app, backend } = await start();
		await backend.createPersona('work', 'Work Mira');
		const sent: unknown[][] = [];
		const set: unknown[][] = [];
		const first = backend.sendFirstMessage.bind(backend);
		backend.sendFirstMessage = async (...a: Parameters<typeof first>) => (sent.push(a), first(...a));
		const setPersona = backend.setDmPersona.bind(backend);
		backend.setDmPersona = async (...a) => (set.push(a), setPersona(...a));
		const asking = app.messageChoosing('u-new');
		await tick();
		app.personas.pick('work');
		app.personas.confirm();
		const dm = await asking;
		expect(dm?.draft).toBe(true);
		await app.send(dm!.id, 'hello as work');
		expect(sent).toEqual([['u-new', 'hello as work', 'work']]);
		expect(set).toEqual([]);
		const started = app.dms.find((d) => d.memberIds.includes('u-new'));
		expect(started?.myPersona).toBe('work');
		expect(app.shownIn(started!.id, app.meId!).name).toBe('Work Mira');
	});
});

describe('a first message that fails', () => {
	it('goes back into the input field, and is not given back once it was sent', async () => {
		const { app, backend } = await start();
		const asking = app.messageChoosing('u-new');
		await tick();
		const dm = (await asking)!;
		const first = backend.sendFirstMessage.bind(backend);
		backend.sendFirstMessage = async () => Promise.reject(new Error('no answer'));
		await app.send(dm.id, 'a long first message');
		expect(app.error).toBe('no answer');
		expect(app.returned?.conversationId).toBe(dm.id);
		expect(app.takeReturned(dm.id)).toBe('a long first message');
		backend.sendFirstMessage = first;
		await app.send(dm.id, 'a long first message');
		expect(app.returned).toBeNull();
		expect(app.dms.some((d) => d.memberIds.includes('u-new'))).toBe(true);
	});
});

// Where a persona is presented, the account's name and picture show nowhere (chat spec §2.11).
describe("somebody else's persona", () => {
	async function masked() {
		const { app } = await start();
		const cid = app.communities[0].id;
		const channel = app.structure[cid].channels[0].id;
		const other = app.roster[cid].members.find((m) => m.userId !== app.meId)!;
		const account = app.userName(other.userId);
		other.persona = { pid: 'owl', displayName: 'Night Owl' };
		return { app, cid, channel, fid: other.userId, account };
	}

	it('is shown in a thread of the community as in its channels', async () => {
		const { app, channel, fid } = await masked();
		const find = app.threads.list.find.bind(app.threads.list);
		app.threads.list.find = (id) => (id === 'thread-1' ? ({ channelId: channel } as ReturnType<typeof find>) : find(id));
		expect(app.shownAt('thread-1', fid).name).toBe('Night Owl');
	});

	it('is the name in mentions, suggestions, reactions, typing, notifications and editing', async () => {
		const { app, channel, fid, account } = await masked();
		const m = { id: 'm1', conversationId: channel, authorId: fid, content: `hi <@${fid}>` } as Message;
		expect(app.mdContext(channel).userName(fid)).toBe('Night Owl');
		expect(app.textOf(m)).toContain('@Night Owl');
		expect(app.textOf(m)).not.toContain(account);
		expect(app.writerName(m)).toBe('Night Owl');
		expect(app.mentionText(`<@${fid}>`, channel)).toBe('@Night Owl');
		expect(app.mentionables(channel).find((x) => x.id === fid)?.name).toBe('Night Owl');
		(app as unknown as { reactors: Record<string, string[]> }).reactors[`m1 👍`] = [fid];
		expect(app.reactorNames('m1', '👍', channel)).toEqual(['Night Owl']);
		(app as unknown as { typing: { note(c: string, u: string, now: number): void } }).typing.note(channel, fid, Date.now());
		expect(app.typingNames(channel)).toContain('Night Owl');
		expect(app.typingNames(channel)).not.toContain(account);
	});

	it('is known as presented where the profile is opened from', async () => {
		const { app, cid, channel, fid } = await masked();
		const where = () => app.personaIn(app.profileOpen!.communityId ?? app.profileOpen!.place, fid);
		app.openProfile(fid, cid);
		expect(where()?.pid).toBe('owl');
		app.openProfile(fid, undefined, channel);
		expect(where()?.pid).toBe('owl');
		app.openProfile(fid);
		expect(where()).toBeUndefined();
	});
});
