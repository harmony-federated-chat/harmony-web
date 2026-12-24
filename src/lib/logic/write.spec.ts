// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { accountExists, lookupProblem, parseAddress, startProblem, suggestions } from './write';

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

	it('says plainly that somebody who never signed in cannot be written to', () => {
		expect(startProblem('unexpected answer: emil@a.example cannot receive DMs: no harmony-chat provider is registered')).toBe(
			'emil@a.example cannot receive messages yet. They have to sign in to Harmony once.'
		);
		expect(startProblem('Too many tries')).toBe('Could not start the conversation: Too many tries');
	});

	it('tells an account that is not there from a server that does not answer', () => {
		expect(accountExists({ display_name: null, created_at: null })).toBe(false);
		expect(accountExists({ created_at: 5 })).toBe(true);
		expect(accountExists({ display_name: 'Maja' })).toBe(true);
		expect(lookupProblem('found', 'maja@a.example')).toBeNull();
		expect(lookupProblem('missing', 'maja@a.example')).toBe('There is no account maja@a.example.');
		expect(lookupProblem('unreachable', 'maja@a.example')).toBe('Could not reach a.example. Check the address and try again.');
	});
});
