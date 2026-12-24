// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { GROUP_FULL, MAX_OTHERS, lookupProblem, notAskedNote, parseAddress, startProblem, suggestions, targetProblem, within } from './write';

describe('"Write to somebody"', () => {
	it('reads an address name@server', () => {
		expect(parseAddress(' Maja@A.Example ')).toBe('maja@a.example');
		expect(parseAddress('@maja@a.localhost:20160')).toBe('maja@a.localhost:20160');
		for (const bad of ['', 'maja', 'maja@', '@a.example', 'maja@nowhere', 'ma ja@a.example', 'maja@a.example/x', 'maja@http://a.example', 'a@b@c.example']) {
			expect(parseAddress(bad), bad).toBeNull();
		}
	});

	const people = [
		{ id: 'me@a.example', displayName: 'Me' },
		{ id: 'oskar@a.example', displayName: 'Oskar' },
		{ id: 'nina@b.example', displayName: 'Nina Berg' },
		{ id: 'blocked@a.example', displayName: 'Blocked Nina' },
		{ id: 'unknown', displayName: 'No address' }
	];
	const who = (query: string, chosen: string[] = []) =>
		suggestions(people, { me: 'me@a.example', blocked: ['blocked@a.example'], chosen, query }).map((p) => p.id);

	it('suggests the people one knows, not oneself, the blocked or the chosen', () => {
		expect(who('')).toEqual(['nina@b.example', 'oskar@a.example']);
		expect(who('nina')).toEqual(['nina@b.example']);
		expect(who('b.exam')).toEqual(['nina@b.example']);
		expect(who('', ['nina@b.example'])).toEqual(['oskar@a.example']);
		expect(suggestions(Array.from({ length: 20 }, (_, i) => ({ id: `u${i}@a.example`, displayName: `U${i}` })), { me: '', blocked: [], chosen: [], query: '' })).toHaveLength(6);
	});

	it('reads the server of an address as the browser does', () => {
		expect(parseAddress('maja@a.example:443')).toBe('maja@a.example');
		expect(parseAddress('Maja@bücher.example')).toBe('maja@xn--bcher-kva.example');
	});

	const unavailable = (fid: string, unreachable: boolean) => Object.assign(new Error(`${fid} cannot receive DMs: x`), { name: 'PeerUnavailable', fid, unreachable });

	it('tells somebody who never signed in from a server that does not answer', () => {
		expect(startProblem(unavailable('emil@a.example', false))).toBe('emil@a.example cannot receive messages yet. They have to sign in to Harmony once.');
		expect(startProblem(unavailable('emil@b.example', true))).toBe('Could not reach b.example. Check the address and try again.');
		expect(startProblem(new Error('Too many tries'))).toBe('Could not start the conversation: Too many tries');
	});

	it('says why somebody cannot be written to before asking anything', () => {
		const who = (ids: string[]) => targetProblem(ids, { me: 'me@a.example', blocked: ['bob@a.example'], nameOf: (id) => (id === 'bob@a.example' ? 'Bob' : id) });
		expect(who(['maja@a.example'])).toBeNull();
		expect(who(['me@a.example'])).toBe('That is your own address.');
		expect(who(['maja@a.example', 'bob@a.example'])).toBe('You have blocked Bob. Unblock them first.');
		expect(who(Array.from({ length: MAX_OTHERS }, (_, i) => `u${i}@a.example`))).toBeNull();
		expect(who(Array.from({ length: MAX_OTHERS + 1 }, (_, i) => `u${i}@a.example`))).toBe(GROUP_FULL);
	});

	it('gives up on a lookup that does not answer', async () => {
		vi.useFakeTimers();
		const slow = within(new Promise<string>(() => {}), 10_000, 'gave up');
		await vi.advanceTimersByTimeAsync(10_000);
		expect(await slow).toBe('gave up');
		expect(await within(Promise.resolve('there'), 10_000, 'gave up')).toBe('there');
		vi.useRealTimers();
	});

	it('names who could not be asked', () => {
		expect(notAskedNote(['Emil'])).toBe('Could not send a message request to Emil.');
		expect(notAskedNote(['Emil', 'Frida'])).toBe('Could not send a message request to Emil, Frida.');
	});

	it('tells an account that is not there from a server that does not answer', () => {
		expect(lookupProblem('found', 'maja@a.example')).toBeNull();
		expect(lookupProblem('missing', 'maja@a.example')).toBe('There is no account maja@a.example.');
		expect(lookupProblem('unreachable', 'maja@a.example')).toBe('Could not reach a.example. Check the address and try again.');
	});
});
