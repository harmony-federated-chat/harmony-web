// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { notificationFor, pushScope } from './push';
import { asChoice, contentOf, hostOfScope, perTag, withContent, type ContentDeps, type PushLine, type PushNews } from './push-content';

const line = (by: string, text: string, more: Partial<PushLine> = {}): PushLine => ({ id: `m-${by}-${text}`, by, text, sticker: false, files: [], ...more });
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
		const reader = { connect: vi.fn(async () => {}), read: vi.fn(async () => news), signedIn: vi.fn(async () => true) };
		const d = {
			choice: async () => 'message' as const,
			open: vi.fn(async () => reader),
			alone: vi.fn(async (run: () => Promise<void>) => (await run(), true)),
			onScreen: async () => undefined,
			wait: () => never,
			...over
		} satisfies ContentDeps;
		return { d, reader };
	}

	it('shows who wrote and what, under the tag and path of the channel', async () => {
		const { d, reader } = deps();
		expect(await withContent(payload, d)).toEqual({ ...present, title: '#general - Garden', body: 'Anna: hi', from: 'm-Anna-hi', last: 'm-Anna-hi' });
		expect(reader.read).toHaveBeenCalledWith(JSON.stringify(payload), undefined);
		expect(reader.connect).not.toHaveBeenCalled();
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
		expect(d.open).not.toHaveBeenCalled();
		expect(e.open).not.toHaveBeenCalled();
	});
	it('falls back to the present text on any failure', async () => {
		const fail = async () => Promise.reject(new Error('no'));
		const cases = [
			deps({ choice: fail }),
			deps({ open: fail }),
			deps({ open: async () => undefined }),
			deps({ onScreen: fail }),
			deps({}, room())
		].map((c) => c.d);
		const refused = deps();
		refused.reader.read.mockRejectedValue('Doubt');
		const gone = deps();
		gone.reader.signedIn.mockResolvedValue(false);
		for (const d of [...cases, refused.d, gone.d]) expect(await withContent(payload, d)).toEqual(present);
	});
	it('falls back when the time is up, whatever comes later', async () => {
		const { d } = deps({ open: () => never, wait: async () => {} });
		const note = vi.fn();
		expect(await withContent(payload, { ...d, note })).toEqual(present);
		expect(note).toHaveBeenCalledWith('it took too long');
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
		const { d } = deps({ onScreen: async () => ({ from: 'm0', last: 'm1' }), open: async () => undefined });
		expect(await withContent(payload, d)).toEqual({ ...present, from: 'm0' });
	});
	it('signs in at another server only while no tab runs the client', async () => {
		const free = deps({ host: 'b.test' });
		expect((await withContent(payload, free.d)).body).toBe('Anna: hi');
		expect(free.reader.connect).toHaveBeenCalledWith('b.test');
		const taken = deps({ host: 'b.test', alone: async () => false });
		expect(await withContent(payload, taken.d)).toEqual(present);
		expect(taken.reader.connect).not.toHaveBeenCalled();
		expect(taken.reader.read).not.toHaveBeenCalled();
	});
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
