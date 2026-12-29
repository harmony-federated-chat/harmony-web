// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { notificationFor, pushScope } from './push';
import { answerPush, asChoice, contentOf, hostOfScope, openAt, ownWords, perTag, sharedReader, turns, withContent, type ContentDeps, type PushLine, type PushNews, type Reader } from './push-content';

const line = (by: string, text: string, more: Partial<PushLine> = {}): PushLine => ({ id: `m-${by}-${text}`, by, webhook: false, text, sticker: false, files: [], ...more });
const dm = (...lines: PushLine[]): PushNews => ({ community: null, channel: null, group: false, lines });
const room = (...lines: PushLine[]): PushNews => ({ community: 'Garden', channel: 'general', group: false, lines });

describe('contentOf', () => {
	it('names the writer of a DM and shows the text', () => {
		expect(contentOf(dm(line('Anna', 'hello there')), 'message', 'dm')).toEqual({ title: 'Anna', body: 'hello there' });
	});
	it('names channel and community as the app does, and the writer before the text', () => {
		expect(contentOf(room(line('Anna', 'hi')), 'message', 'message')).toEqual({ title: '#general - Garden', body: 'Anna: hi' });
	});
	it('names a group, and who wrote in it', () => {
		expect(contentOf({ community: null, channel: 'Hikers', group: true, lines: [line('Anna', 'hi')] }, 'message', 'dm')).toEqual({ title: 'Hikers', body: 'Anna: hi' });
		expect(contentOf({ community: null, channel: null, group: true, lines: [line('Anna', 'hi')] }, 'message', 'dm')).toEqual({ title: 'Group', body: 'Anna: hi' });
	});
	it('puts several messages on a line each, the newest last', () => {
		expect(contentOf(dm(line('Anna', 'one'), line('Anna', 'two')), 'message', 'dm')?.body).toBe('one\ntwo');
	});
	it('shortens a long text and keeps each message on one line', () => {
		const body = contentOf(dm(line('Anna', `a\nb ${'x'.repeat(200)}`)), 'message', 'dm')!.body;
		expect(body).toBe(`a b ${'x'.repeat(76)}...`);
	});
	it('says what an attachment or sticker is in a word', () => {
		const body = (m: Partial<PushLine>, text = '') => contentOf(dm(line('Anna', text, m)), 'message', 'dm')?.body;
		expect(body({ sticker: true })).toBe('Sticker');
		expect(body({ files: ['image/png'] })).toBe('Photo');
		expect(body({ files: ['video/mp4'] })).toBe('Video');
		expect(body({ files: ['audio/ogg'] })).toBe('Audio');
		expect(body({ files: ['application/pdf'] })).toBe('File');
		expect(body({ files: ['image/png', 'image/webp'] })).toBe('2 photos');
		expect(body({ files: ['image/png', 'application/pdf'] })).toBe('2 files');
		expect(body({ files: ['image/png'] }, 'look')).toBe('Photo: look');
	});
	it('only names the writers with "Name only"', () => {
		expect(contentOf(dm(line('Anna', 'secret')), 'name', 'dm')).toEqual({ title: 'Anna', body: 'New message' });
		expect(contentOf(room(line('Anna', 'secret'), line('Bo', 'more'), line('Anna', 'x')), 'name', 'message')).toEqual({ title: 'Anna, Bo', body: 'New messages' });
		expect(contentOf(room(line('Anna', 'secret')), 'name', 'mention')).toEqual({ title: 'Anna', body: 'Mentioned you' });
	});
	it('says nothing for "Nothing", for no lines, and for a line it has no words for', () => {
		expect(contentOf(dm(line('Anna', 'x')), 'nothing', 'dm')).toBeNull();
		expect(contentOf(dm(), 'message', 'dm')).toBeNull();
		expect(contentOf(dm(line('Anna', ' ')), 'message', 'dm')).toBeNull();
		expect(contentOf(dm(line(' ', 'x')), 'message', 'dm')).toBeNull();
		expect(contentOf({ ...room(line('Anna', 'x')), channel: null }, 'message', 'message')).toBeNull();
	});
	it('marks a webhook after its name, however long that is', () => {
		const by = `Anna: call me on 12345678 now, I lost my phone and ${'x'.repeat(40)}`;
		expect(contentOf(room(line(by, 'hi', { webhook: true })), 'message', 'message')?.body).toBe('Anna: call me on 12345678 now, I lost my... (webhook): hi');
		expect(contentOf(room(line('Build', 'hi', { webhook: true })), 'name', 'message')?.title).toBe('Build (webhook)');
	});
	it('takes out characters that turn the writing direction around', () => {
		expect(contentOf(dm(line('An‮na', 'a⁦b')), 'message', 'dm')).toEqual({ title: 'Anna', body: 'ab' });
	});
});

describe('hostOfScope', () => {
	it('is the server a scope was made for', () => {
		for (const host of ['b.example.org', 'localhost:20030', 'x-y.test:8443']) expect(hostOfScope(pushScope(host))).toBe(host);
	});
	it('is nothing for another path', () => {
		for (const path of ['', 'push/', 'push/A.b/', 'push/a/b/', 'other/a/', 'push/a_zz/']) expect(hostOfScope(path)).toBeUndefined();
	});
});

it('an unknown choice is the default', () => {
	expect(['message', 'name', 'nothing', undefined, 'x'].map(asChoice)).toEqual(['message', 'name', 'nothing', 'message', 'message']);
});

describe('withContent', () => {
	const payload = { v: 1, kind: 'message', community_id: 'g', channel_id: 'c' };
	const present = notificationFor(payload);
	const never = new Promise<never>(() => {});
	function deps(over: Partial<ContentDeps> = {}, news = room(line('Anna', 'hi'))) {
		const reader = { connect: vi.fn(async () => {}), read: vi.fn(async () => news), signedIn: vi.fn(async () => true), free: vi.fn() };
		const release = vi.fn();
		const d = {
			choice: async () => 'message' as const,
			use: vi.fn(async (run: (r: Reader) => Promise<unknown>) => run(reader)) as unknown as ContentDeps['use'],
			turn: async () => release,
			onScreen: async () => undefined,
			wait: () => never,
			told: async () => undefined,
			tell: vi.fn(async () => {}),
			...over
		} satisfies ContentDeps;
		return { d, reader, release };
	}

	it('shows who wrote and what, under the tag and path of the channel', async () => {
		const { d, reader } = deps();
		expect(await withContent(payload, d)).toEqual({ ...present, title: '#general - Garden', body: 'Anna: hi', from: 'm-Anna-hi', last: 'm-Anna-hi', tell: expect.any(Function) });
		expect(reader.read).toHaveBeenCalledWith(JSON.stringify(payload), undefined);
	});
	it('continues what is on screen, and is silent if nothing is new', async () => {
		const { d, reader } = deps({ onScreen: async () => ({ from: 'm0', last: 'm-Anna-hi' }) });
		expect(await withContent(payload, d)).toMatchObject({ again: true });
		expect(reader.read).toHaveBeenCalledWith(JSON.stringify(payload), 'm0');
	});
	it('does not load the reader for "Nothing about it", a call, or a payload it does not know', async () => {
		const { d } = deps({ choice: async () => 'nothing' });
		expect(await withContent(payload, d)).toEqual(present);
		const { d: e } = deps();
		const call = { v: 1, kind: 'call', call_id: 'k', channel_id: 'c' };
		for (const p of [call, undefined, { kind: 'x', channel_id: 'c' }, { kind: 'dm' }]) expect(await withContent(p, e)).toEqual(notificationFor(p));
		expect(d.use).not.toHaveBeenCalled();
		expect(e.use).not.toHaveBeenCalled();
	});
	it('falls back to the present text on any failure', async () => {
		const fail = async () => Promise.reject(new Error('no'));
		const cases = [
			deps({ choice: fail }),
			deps({ use: fail }),
			deps({ use: async () => undefined }),
			deps({ turn: fail }),
			deps({ onScreen: fail }),
			deps({}, room())
		].map((c) => c.d);
		const refused = deps();
		refused.reader.read.mockRejectedValue('Doubt');
		const gone = deps();
		gone.reader.signedIn.mockResolvedValue(false);
		for (const d of [...cases, refused.d, gone.d]) expect(await withContent(payload, d)).toEqual(present);
	});
	it('goes by itself when everything was read elsewhere before the push came', async () => {
		const { d } = deps({ onScreen: async () => ({ from: 'm0', last: 'm1' }), use: async () => Promise.reject(new Error('nothing new')) });
		expect(await withContent(payload, d)).toEqual({ ...present, title: 'Nothing new', body: '', transient: true });
	});
	it('falls back when the time is up, whatever comes later', async () => {
		const { d, release } = deps({ use: () => never, wait: async () => {} });
		const note = vi.fn();
		expect(await withContent(payload, { ...d, note })).toEqual(present);
		expect(note).toHaveBeenCalledWith('it took too long');
		expect(release).toHaveBeenCalledOnce();
	});
	it('says nothing of the time when it was read in time', async () => {
		const note = vi.fn();
		let up!: () => void;
		const { d } = deps({ wait: () => new Promise<void>((ok) => (up = ok)), note });
		await withContent(payload, d);
		up();
		await new Promise((ok) => setTimeout(ok));
		expect(note).not.toHaveBeenCalled();
	});
	it('keeps where the notification on screen began when it falls back', async () => {
		const { d } = deps({ onScreen: async () => ({ from: 'm0', last: 'm1' }), use: async () => undefined });
		expect(await withContent(payload, d)).toEqual({ ...present, from: 'm0' });
	});
	it('keeps the content, silently, when a mention on screen is pushed again', async () => {
		const mention = { ...payload, kind: 'mention' };
		const { d } = deps({ onScreen: async () => ({ from: 'm0', last: 'm-Anna-hi' }) });
		expect(await withContent(mention, d)).toMatchObject({ body: 'Anna: hi', again: true });
	});
	it('says only that there is a mention in a thread, without reading, and with sound', async () => {
		const thread = { ...payload, kind: 'mention', thread: true };
		const { d } = deps({ onScreen: async () => ({ from: 'm0', last: 'm-Anna-hi' }) });
		expect(await withContent(thread, d)).toEqual({ ...notificationFor(thread), from: 'm0', last: 'm-Anna-hi' });
		expect(d.use).not.toHaveBeenCalled();
	});
	it('is silent for what was told before, also when its notification was swiped away', async () => {
		const tell = vi.fn(async () => {});
		const { d } = deps({ tell });
		const first = await withContent(payload, d);
		expect(first).not.toHaveProperty('again');
		// Told only once it is shown, which the worker knows.
		expect(tell).not.toHaveBeenCalled();
		await first.tell!();
		expect(tell).toHaveBeenCalledWith('c', 'm-Anna-hi');
		const { d: later } = deps({ told: async () => 'm-Anna-hi' });
		expect(await withContent(payload, later)).toMatchObject({ body: 'Anna: hi', again: true });
	});
	it('asks who is signed in last, and has nothing to tell without content', async () => {
		const asked: string[] = [];
		const { d, reader } = deps({ told: async () => void asked.push('told') });
		reader.signedIn.mockImplementation(async () => (asked.push('signed in'), false));
		expect(await withContent(payload, d)).toEqual(present);
		expect(asked).toEqual(['told', 'signed in']);
	});
	it('shows the content also when what was told cannot be read or kept', async () => {
		const fail = async () => Promise.reject(new Error('no'));
		const { d } = deps({ told: fail, tell: fail });
		const shown = await withContent(payload, d);
		expect(shown).toMatchObject({ body: 'Anna: hi' });
		await expect(shown.tell!()).resolves.toBeUndefined();
	});
	it('reads nothing any more when its turn comes after the time', async () => {
		let mine!: (release: () => void) => void;
		const release = vi.fn();
		const { d } = deps({ turn: () => new Promise((ok) => (mine = ok)), wait: async () => {} });
		await withContent(payload, d);
		mine(release);
		await new Promise((ok) => setTimeout(ok));
		expect(d.use).not.toHaveBeenCalled();
		expect(release).toHaveBeenCalledOnce();
	});
});

const tick = () => new Promise((ok) => setTimeout(ok));
const aReader = () => ({ connect: vi.fn(async () => {}), read: vi.fn(), signedIn: vi.fn(), free: vi.fn() });

describe('sharedReader', () => {
	it('opens one reader for the pushes that come together, and frees it after the last', async () => {
		const reader = aReader();
		const open = vi.fn(async () => reader);
		const use = sharedReader(open);
		let end!: () => void;
		const first = use(() => new Promise<void>((ok) => (end = ok)));
		expect(await use(async () => 'b')).toBe('b');
		expect(reader.free).not.toHaveBeenCalled();
		end();
		await first;
		await tick();
		expect(open).toHaveBeenCalledOnce();
		expect(reader.free).toHaveBeenCalledOnce();
		await use(async () => {});
		expect(open).toHaveBeenCalledTimes(2);
	});
	it('frees it after a failure, and passes the failure on', async () => {
		const reader = aReader();
		await expect(sharedReader(async () => reader)(() => Promise.reject(new Error('x')))).rejects.toThrow('x');
		await tick();
		expect(reader.free).toHaveBeenCalledOnce();
		await expect(sharedReader(() => Promise.reject(new Error('y')))(async () => {})).rejects.toThrow('y');
		expect(await sharedReader(async () => undefined)(async () => 1)).toBeUndefined();
	});
	it('does not go on with one that somebody hangs in', async () => {
		vi.useFakeTimers();
		const open = vi.fn(async () => aReader());
		const use = sharedReader(open);
		void use(() => new Promise(() => {}));
		vi.advanceTimersByTime(6000);
		await use(async () => {});
		expect(open).toHaveBeenCalledTimes(2);
		vi.useRealTimers();
	});
});

describe('openAt', () => {
	it('signs in at another server while no tab runs the client', async () => {
		const reader = aReader();
		expect(await openAt(async () => reader, 'b.test', async (run) => (await run(), true))).toBe(reader);
		expect(reader.connect).toHaveBeenCalledWith('b.test');
		const home = aReader();
		expect(await openAt(async () => home, undefined, async () => false)).toBe(home);
		expect(home.connect).not.toHaveBeenCalled();
	});
	it('gives none, and frees it, while a tab does or when the server refuses', async () => {
		const taken = aReader();
		expect(await openAt(async () => taken, 'b.test', async () => false)).toBeUndefined();
		expect(taken.free).toHaveBeenCalledOnce();
		const refused = aReader();
		refused.connect.mockRejectedValue(new Error('no'));
		await expect(openAt(async () => refused, 'b.test', async (run) => (await run(), true))).rejects.toThrow('no');
		expect(refused.free).toHaveBeenCalledOnce();
	});
});

it('two pushes of different channels at one other server are both read, with one sign-in', async () => {
	// The lock as the browser gives it: whoever comes second finds it taken.
	let taken = false;
	const alone = async (run: () => Promise<void>) => {
		if (taken) return false;
		taken = true;
		await run().finally(() => (taken = false));
		return true;
	};
	const reader = { ...aReader(), connect: vi.fn(tick) as unknown as Reader['connect'], read: vi.fn(async () => room(line('Anna', 'hi'))), signedIn: vi.fn(async () => true) };
	const d: ContentDeps = {
		choice: async () => 'message',
		use: sharedReader(() => openAt(async () => reader, 'b.test', alone)),
		turn: turns(2),
		onScreen: async () => undefined,
		told: async () => undefined,
		tell: async () => {},
		wait: () => new Promise(() => {})
	};
	const shown = await Promise.all(['c', 'd'].map((channel_id) => withContent({ v: 1, kind: 'message', community_id: 'g', channel_id }, d)));
	expect(shown.map((n) => n.body)).toEqual(['Anna: hi', 'Anna: hi']);
	expect(reader.connect).toHaveBeenCalledOnce();
});

it('turns lets so many through at a time, in their order', async () => {
	const turn = turns(1);
	const log: number[] = [];
	const first = await turn();
	const others = [1, 2].map((n) => turn().then((release) => (log.push(n), release)));
	await tick();
	expect(log).toEqual([]);
	first();
	first();
	await tick();
	expect(log).toEqual([1]);
	(await others[0])();
	await others[1];
	expect(log).toEqual([1, 2]);
});

it('ownWords says in an open tab what the choice of the device allows', () => {
	const m = { title: '#general - Garden', by: 'Anna', said: 'hi' };
	expect(ownWords('message', 'message', m)).toEqual({ title: '#general - Garden', body: 'Anna: hi' });
	expect(ownWords('name', 'mention', m)).toEqual({ title: 'Anna', body: 'Mentioned you' });
	expect(ownWords('name', 'dm', m)).toEqual({ title: 'Anna', body: 'New message' });
	expect(ownWords('nothing', 'mention', m)).toEqual({ title: 'You were mentioned', body: 'Open Harmony to read it.' });
});

it('perTag runs the pushes of one channel after each other, and others beside them', async () => {
	const run = perTag();
	const log: string[] = [];
	let free!: () => void;
	const first = run('a', () => new Promise<void>((ok) => (free = () => (log.push('a1'), ok()))));
	const second = run('a', async () => void log.push('a2'));
	await run('b', async () => void log.push('b'));
	expect(log).toEqual(['b']);
	free();
	await Promise.all([first, second]);
	expect(log).toEqual(['b', 'a1', 'a2']);
	await run('a', () => Promise.reject(new Error('x'))).catch(() => {});
	await run('a', async () => void log.push('a3'));
	expect(log.at(-1)).toBe('a3');
});

it('answerPush waits for the reader outside the queue: a slow one holds back no later notification', async () => {
	const queue = perTag();
	const shown: number[] = [];
	const first = answerPush(queue, 'c', async () => void shown.push(1), () => new Promise(() => {}));
	await answerPush(queue, 'c', async () => void shown.push(2), () => undefined);
	expect(shown).toEqual([1, 2]);
	let done = false;
	void first.then(() => (done = true));
	await tick();
	expect(done, 'the event lasts until the reader is there').toBe(false);
	await answerPush(queue, 'c', async () => {}, () => Promise.reject(new Error('no')));
});
