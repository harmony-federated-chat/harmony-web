// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { cleanDomain, permits, shutOut } from './servers';
import type { FederationPolicy } from '../backend/types';

describe('a domain as typed', () => {
	it('is trimmed, lowercased and freed of an address around it', () => {
		expect(cleanDomain('  Evil.Example ')).toBe('evil.example');
		expect(cleanDomain('https://chat.example.net/')).toBe('chat.example.net');
		expect(cleanDomain('b.test:8443')).toBe('b.test:8443');
		expect(cleanDomain('xn--bl-yia.example')).toBe('xn--bl-yia.example');
		expect(cleanDomain('blå.example')).toBe('xn--bl-zia.example');
	});

	it('is nothing when it is no domain', () => {
		for (const bad of ['', 'example', 'a b.example', 'me@evil.example', 'evil..example', '-a.example', 'a.example/path', 'a.example:x', '*.example', `${'a'.repeat(64)}.example`]) expect(cleanDomain(bad), bad).toBeNull();
	});
});

describe('who a community policy lets in (as the server decides it)', () => {
	const home = 'home.example';
	it('always lets in its own server', () => {
		expect(permits({ mode: 'allowlist', domains: [] }, home, home)).toBe(true);
		expect(permits({ mode: 'blocklist', domains: [home] }, home, home)).toBe(true);
	});

	it('reads the list by mode; an entry without port covers every port', () => {
		expect(permits({ mode: 'open', domains: ['a.test'] }, home, 'a.test')).toBe(true);
		expect(permits({ mode: 'blocklist', domains: ['a.test'] }, home, 'A.test:8443')).toBe(false);
		expect(permits({ mode: 'blocklist', domains: ['a.test'] }, home, 'sub.a.test')).toBe(true);
		expect(permits({ mode: 'allowlist', domains: ['a.test:1'] }, home, 'a.test')).toBe(false);
		expect(permits({ mode: 'allowlist', domains: ['a.test'] }, home, 'a.test:1')).toBe(true);
	});

	it('counts only the members a change shuts out now', () => {
		const members = ['home.example', 'a.test', 'a.test', 'b.test'];
		const open: FederationPolicy = { mode: 'open', domains: [] };
		expect(shutOut(members, home, open, { mode: 'blocklist', domains: ['a.test'] })).toBe(2);
		expect(shutOut(members, home, open, { mode: 'allowlist', domains: ['a.test'] })).toBe(1);
		expect(shutOut(members, home, { mode: 'blocklist', domains: ['a.test'] }, { mode: 'allowlist', domains: [] })).toBe(1);
	});
});
