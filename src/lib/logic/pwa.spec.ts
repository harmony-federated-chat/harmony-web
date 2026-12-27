// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { answersWithShell, servedFromCache } from './pwa';

const assets = new Set(['/_app/immutable/a.js', '/manifest.webmanifest']);
const req = (url: string, method = 'GET') => ({ url: 'https://h.example' + url, method });

describe('servedFromCache', () => {
	it('serves listed static assets of this origin', () => {
		expect(servedFromCache(req('/_app/immutable/a.js'), 'https://h.example', assets)).toBe(true);
	});
	it('never serves the API, other paths, other origins or non-GET', () => {
		expect(servedFromCache(req('/api/v1/messages'), 'https://h.example', assets)).toBe(false);
		expect(servedFromCache(req('/media/x.png'), 'https://h.example', assets)).toBe(false);
		expect(servedFromCache({ url: 'https://evil.example/_app/immutable/a.js', method: 'GET' }, 'https://h.example', assets)).toBe(false);
		expect(servedFromCache(req('/_app/immutable/a.js', 'POST'), 'https://h.example', assets)).toBe(false);
	});
});

describe('answersWithShell', () => {
	const root = 'https://h.example/';
	it('takes every page of the app, whatever its query', () => {
		for (const p of ['', 'login', 'channels/@me', 'channels/c/d?thread=t', 'auth/callback?code=x', 'invite/abc', 'invite/abc?at=b.example', 'settings'])
			expect(answersWithShell(root + p, root), p).toBe(true);
	});
	it('leaves what the server makes to the network', () => {
		for (const p of ['download', 'download/x.exe', '.p2/core/v1/capabilities', '.well-known/x', 'healthz', 'readyz', 'invite/abc/signup', 'device?user_code=x', 'invite-image/x', 'something-new', '%zz'])
			expect(answersWithShell(root + p, root), p).toBe(false);
	});
});
