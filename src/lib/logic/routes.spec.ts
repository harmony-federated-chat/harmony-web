// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { backFromSettings, channelPath, dmPath, invitePath, inviteSignupPath, parseInvite, parseRoute, settingsSection, ME } from './routes';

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
		// The code of another server's invite makes no account on this one.
		expect(inviteSignupPath('/invite/abc?host=a.example')).toBeNull();
	});
});

describe('invites typed or pasted into "Join with an invite"', () => {
	const home = ['b.localhost:8443', 'b.localhost'];
	it('takes a bare code or a link of the home server as the home server\'s', () => {
		expect(parseInvite(' k3j ', home)).toEqual({ code: 'k3j', host: null });
		expect(parseInvite('https://b.localhost:8443/invite/k3j', home)).toEqual({ code: 'k3j', host: null });
	});
	it('names the server of a link to another server', () => {
		expect(parseInvite('https://a.localhost:8443/invite/zz9/', home)).toEqual({ code: 'zz9', host: 'a.localhost:8443' });
		// Plain HTTP: the port is not part of the name.
		expect(parseInvite('http://A.test:8080/invite/zz9?x=1', home)).toEqual({ code: 'zz9', host: 'a.test' });
	});
	it('puts the server into the invite page path', () => {
		expect(invitePath('k 3', null)).toBe('/invite/k%203');
		expect(invitePath('zz9', 'a.localhost:8443')).toBe('/invite/zz9?host=a.localhost%3A8443');
	});
});

describe('own settings', () => {
	it('open on the page an address names, old addresses too', () => {
		expect(settingsSection('#personas')).toBe('personas');
		expect(settingsSection('#security')).toBe('backup');
		expect(settingsSection('')).toBe('account');
		expect(settingsSection('#nothing')).toBe('account');
	});

	it('lead back to where one came from in the chat, else to the messages', () => {
		const from = (path: string) => backFromSettings(new URL(path, 'https://h.example'));
		expect(from('/channels/c1/ch2?thread=t3')).toBe('/channels/c1/ch2?thread=t3');
		expect(from('/channels/@me/dm1')).toBe('/channels/@me/dm1');
		expect(from('/login')).toBeNull();
		expect(from('/settings#personas')).toBeNull();
		expect(backFromSettings(undefined)).toBeNull();
	});
});
