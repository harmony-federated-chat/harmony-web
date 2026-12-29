// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The mapping of personas, bots and the administration (desktop `real/account.rs` tests).
import { describe, expect, it } from 'vitest';
import { creationPolicy, toAdminCommunity, toAdminSettings, toAdminUser, toReport, toReportDetail, toBot, toPersona, toServer, toSignupLink, validUsername } from './wasm-admin';

describe('the administration, as the desktop maps it', () => {
	it('the allowlist is typed as domains and comes back joined', () => {
		const s = { signups: true, emailLoginCodes: false, smtpConfigured: false, localCreation: 'admins', foreignCreation: 'allowlist', foreignAllow: 'B.test, c.test ;d.test' };
		const p = creationPolicy(s);
		expect(p.foreign_allow).toEqual(['b.test', 'c.test', 'd.test']);
		expect(p.local).toBe('admins');
		const back = toAdminSettings({ allow_signups: 'withToken', email_login_codes: true, smtp_configured: true, community_creation: p });
		expect(back).toMatchObject({ signups: true, emailLoginCodes: true, smtpConfigured: true, foreignAllow: 'b.test, c.test, d.test' });
		expect(toAdminSettings({ allow_signups: 'disabled', email_login_codes: false, smtp_configured: false, community_creation: p }).signups).toBe(false);
	});

	it('users map times to milliseconds and missing emails to empty', () => {
		const u = toAdminUser({ id: '1', username: 'a', display_name: 'A', email: null, is_admin: true, admin_by_config: true, disabled: false, last_seen_at: 5 });
		expect(u).toEqual({ id: '1', username: 'a', name: 'A', email: '', isAdmin: true, adminByConfig: true, disabled: false, lastSeen: 5000 });
		expect(toAdminUser({ id: '2', username: 'b', display_name: 'B', email: 'b@x', is_admin: false, admin_by_config: false, disabled: true, last_seen_at: null }).lastSeen).toBeUndefined();
	});

	it('a signup link tells how many uses are left', () => {
		expect(toSignupLink({ id: 'l', url: 'u', expires_at: 'soon', usage_limit: 5, usage_count: 7 }).usesLeft).toBe(0);
		expect(toSignupLink({ id: 'l', url: 'u', expires_at: 'soon', usage_limit: 5, usage_count: 2 })).toEqual({ id: 'l', url: 'u', expires: 'soon', usesLeft: 3 });
	});

	it('bots and personas drop what the page does not show', () => {
		const bot = toBot({ id: 'b', username: 'r', fid: 'r@x', name: 'R', created_at: 1, keys: [{ id: 'k', name: 'Key 1', hint: 'ab12', created_at: 1, last_used_at: null }] });
		expect(bot).toEqual({ id: 'b', username: 'r', fid: 'r@x', name: 'R', keys: [{ id: 'k', name: 'Key 1', hint: 'ab12' }] });
		expect(toPersona({ pid: 'work', display_name: null, bio: 'hi', avatar: null, banner: 'img' })).toEqual({ pid: 'work', bio: 'hi', banner: 'img' });
	});

	it('usernames follow the servers rules', () => {
		expect(validUsername('robot.1_%+-')).toBe(true);
		expect(validUsername('')).toBe(false);
		expect(validUsername('no spaces')).toBe(false);
		expect(validUsername('a@b')).toBe(false);
		expect(validUsername('x'.repeat(161))).toBe(false);
	});
});

describe('other servers in the administration', () => {
	const seen = { domain: 'evil.example', people: 12, members: 3, reports: 2, last_seen_at: 5, blocked: 'admin', subdomains: true, covered_by: 'evil.example', note: 'spam', by: 'boss@a.test', at: 7 } as const;

	it('map times to milliseconds', () => {
		expect(toServer(seen)).toEqual({ domain: 'evil.example', people: 12, members: 3, reports: 2, lastSeen: 5000, blocked: 'admin', subdomains: true, coveredBy: 'evil.example', note: 'spam', by: 'boss@a.test', at: 7000 });
	});

	it('leave out what is null', () => {
		const s = toServer({ ...seen, last_seen_at: null, blocked: 'no', subdomains: null, covered_by: null, note: null, by: null, at: null });
		expect(s).toEqual({ domain: 'evil.example', people: 12, members: 3, reports: 2, blocked: 'no' });
	});
});

describe('the report inbox and the communities', () => {
	const report = { id: 'r1', kind: 'request' as const, reason: null, created_at: 10, reporter: 'a@x.test', author: 'b@y.test', domain: 'y.test', community: null, status: 'open' as const, moderators: null };

	it('have their times in milliseconds and leave out what is not there', () => {
		expect(toReport(report)).toEqual({ id: 'r1', kind: 'request', created: 10_000, reporter: 'a@x.test', author: 'b@y.test', domain: 'y.test', status: 'open' });
		const d = toReportDetail({ ...report, comment: null, note: 'n', by: 'c@x.test', at: 20, sealed: false, messages: [{ author: 'b@y.test', at: 5, text: 'hi', attachments: 1 }] });
		expect(d).toMatchObject({ note: 'n', by: 'c@x.test', at: 20_000, sealed: false, messages: [{ author: 'b@y.test', at: 5000, text: 'hi', attachments: 1 }] });
		expect('comment' in d).toBe(false);
	});

	it('say whether a community is closed', () => {
		const c = { id: 'c', name: 'Club', owner: 'a@x.test', members: 2, reports: 0, created_at: 1 };
		expect(toAdminCommunity(c).closed).toBeUndefined();
		expect(toAdminCommunity({ ...c, closed: null }).closed).toBeUndefined();
		expect(toAdminCommunity({ ...c, closed: { by: 'a@x.test', at: 2, note: null } }).closed).toEqual({ by: 'a@x.test', at: 2000 });
	});
});
