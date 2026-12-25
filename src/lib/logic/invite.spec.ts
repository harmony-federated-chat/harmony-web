// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { clip, inviteOnServer, linkHost, safeNext, serverError, serverOrigin, validCode } from './invite';

describe('the server someone types to open an invite there', () => {
	it('takes a server, an address name@server or a web address, as https', () => {
		for (const typed of ['b.example', ' B.Example ', 'nina@b.example', '@nina@b.example', 'https://b.example', 'https://b.example/']) {
			expect(serverOrigin(typed), typed).toBe('https://b.example');
		}
		expect(serverOrigin('nina@b.localhost:8443')).toBe('https://b.localhost:8443');
		expect(serverOrigin('b.example:443')).toBe('https://b.example');
		expect(serverOrigin('localhost:5173')).toBe('https://localhost:5173');
		expect(serverOrigin('bücher.example')).toBe('https://xn--bcher-kva.example');
	});

	it('allows plain http only for a localhost name written out', () => {
		expect(serverOrigin('http://localhost:8080')).toBe('http://localhost:8080');
		expect(serverOrigin('http://a.localhost:8080')).toBe('http://a.localhost:8080');
		expect(serverOrigin('http://127.0.0.1:8080')).toBeNull();
		expect(serverOrigin('http://[::1]:8080')).toBeNull();
		expect(serverOrigin('http://b.example')).toBeNull();
		expect(serverOrigin('http://localhost.evil.example')).toBeNull();
	});

	it('says why a server is refused', () => {
		for (const typed of ['http://b.example', ' HTTP://127.0.0.1:8080/ ']) {
			expect(serverError(typed), typed).toBe('This address is not secure. Use https://.');
		}
		for (const typed of ['b.example', '127.0.0.1', 'http://localhost:8080']) expect(serverError(typed), typed).toBe('');
		expect(serverError('nina')).toBe('Enter a server like example.org, or your address name@example.org.');
	});

	it('refuses everything that is more or other than a host and a port', () => {
		for (const typed of [
			'', 'nina', 'nina@', '123', 'javascript:alert(1)', 'ftp://b.example', 'https://b.example/path', 'https://b.example?x=1',
			'https://b.example#x', 'https://user@b.example', 'b.example/invite/x', 'b.example\\@evil.example', 'b.example:0', 'b.example:99999',
			'b .example', '//b.example', 'b.example?next=x', `${'a'.repeat(300)}.example`
		]) {
			expect(serverOrigin(typed), typed).toBeNull();
		}
	});
});

describe('an invite link', () => {
	it('carries only the code and this server to the other one', () => {
		expect(inviteOnServer('https://b.example', 'k3j', 'https://a.example:8443')).toBe('https://b.example/invite/k3j?host=a.example%3A8443');
		// A plain-HTTP development server names itself without its port.
		expect(inviteOnServer('https://b.example', 'k3j', 'http://localhost:5173')).toBe('https://b.example/invite/k3j?host=localhost');
	});

	it('checks the server a link names', () => {
		expect(linkHost('A.Example:8443')).toBe('a.example:8443');
		for (const bad of ['a.example/x', 'x@a.example', 'https://a.example', 'a b', '', `${'a'.repeat(300)}.example`]) expect(linkHost(bad), bad).toBeNull();
	});

	it('names the server a link leads to, not one that looks like it', () => {
		// A Cyrillic "а".
		expect(linkHost('exаmple.org')).toBe('xn--exmple-4nf.org');
		expect(linkHost('a.example:443')).toBe('a.example');
		expect(linkHost('a.example:99999')).toBeNull();
	});

	it('checks the code', () => {
		expect(validCode('k3J_-x')).toBe(true);
		for (const bad of ['', '.', '..', 'a/b', 'a?b', 'a b', 'x'.repeat(129)]) expect(validCode(bad), bad).toBe(false);
	});

	it('cuts long names', () => {
		expect(clip('  Cafe  ', 10)).toBe('Cafe');
		expect(clip('x'.repeat(100), 10)).toBe('xxxxxxxxxx…');
	});

	it('returns only to a path of this app after signing in', () => {
		expect(safeNext('/invite/k3j?host=a.example')).toBe('/invite/k3j?host=a.example');
		for (const bad of [null, 'https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '/\n\\evil.example', 'x', '//', '/\\', '/\t/']) expect(safeNext(bad)).toBe('/channels/@me');
	});
});
