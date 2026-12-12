// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { channelPath, dmPath, inviteSignupPath, parseRoute, ME } from './routes';

describe('routes', () => {
	it('builds paths', () => {
		expect(ME).toBe('@me');
		expect(channelPath('co1', 'ch1')).toBe('/channels/co1/ch1');
		expect(dmPath('d1')).toBe('/channels/@me/d1');
		expect(dmPath()).toBe('/channels/@me');
	});

	it('parses paths', () => {
		expect(parseRoute('/channels/co1/ch1')).toEqual({ kind: 'channel', communityId: 'co1', channelId: 'ch1' });
		expect(parseRoute('/channels/co1')).toEqual({ kind: 'community', communityId: 'co1' });
		expect(parseRoute('/channels/@me')).toEqual({ kind: 'dm-home' });
		expect(parseRoute('/channels/@me/d1')).toEqual({ kind: 'dm', dmId: 'd1' });
		expect(parseRoute('/settings')).toEqual({ kind: 'settings' });
		expect(parseRoute('/login')).toEqual({ kind: 'login' });
		expect(parseRoute('/auth/callback')).toEqual({ kind: 'callback' });
		expect(parseRoute('/invite/abc')).toEqual({ kind: 'invite', code: 'abc' });
		expect(parseRoute('/')).toEqual({ kind: 'home' });
		expect(parseRoute('/nope')).toEqual({ kind: 'unknown' });
	});

	it('tolerates trailing slashes and encoded ids', () => {
		expect(parseRoute('/channels/@me/')).toEqual({ kind: 'dm-home' });
		expect(parseRoute('/channels/a%20b/c')).toEqual({ kind: 'channel', communityId: 'a b', channelId: 'c' });
		expect(channelPath('a b', 'c')).toBe('/channels/a%20b/c');
	});

	it("leads a sign-in for an invite to the server's signup page", () => {
		expect(inviteSignupPath('/invite/abc%20d')).toBe('/invite/abc%20d/signup');
		expect(inviteSignupPath('/channels/@me')).toBeNull();
		expect(inviteSignupPath(null)).toBeNull();
	});
});
