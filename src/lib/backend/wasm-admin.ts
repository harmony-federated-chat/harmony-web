// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Personas, bots and the server administration of `harmony-wasm`, as the app shows them (desktop `real/account.rs`). */
import type { AdminCommunity, OperatorReport, OperatorReportDetail, AdminSettings, AdminUser, BotInfo, PersonaInfo, ServerInfo, SignupLinkInfo } from './types';
import type { AdminCommunityRecord, OperatorReportRecord, OperatorReportDetailRecord, AdminUserRecord, BotRecord, PersonaRecord, ServerRecord, ServerSettingsRecord, SignupLinkRecord } from './wasm-api';

export const toAdminUser = (u: AdminUserRecord): AdminUser => ({
	id: u.id,
	username: u.username,
	name: u.display_name,
	email: u.email ?? '',
	isAdmin: u.is_admin,
	adminByConfig: u.admin_by_config,
	disabled: u.disabled,
	...(u.last_seen_at != null ? { lastSeen: u.last_seen_at * 1000 } : {})
});

export const toServer = (s: ServerRecord): ServerInfo => ({
	domain: s.domain,
	people: s.people,
	members: s.members,
	reports: s.reports,
	blocked: s.blocked,
	...(s.last_seen_at != null ? { lastSeen: s.last_seen_at * 1000 } : {}),
	...(s.subdomains != null ? { subdomains: s.subdomains } : {}),
	...(s.covered_by ? { coveredBy: s.covered_by } : {}),
	...(s.note ? { note: s.note } : {}),
	...(s.by ? { by: s.by } : {}),
	...(s.at != null ? { at: s.at * 1000 } : {})
});

export const toReport = (r: OperatorReportRecord): OperatorReport => ({
	id: r.id,
	kind: r.kind,
	created: r.created_at * 1000,
	reporter: r.reporter,
	status: r.status,
	...(r.reason ? { reason: r.reason } : {}),
	...(r.author ? { author: r.author } : {}),
	...(r.domain ? { domain: r.domain } : {}),
	...(r.community ? { community: r.community } : {})
});

export const toReportDetail = (r: OperatorReportDetailRecord): OperatorReportDetail => ({
	...toReport(r),
	...(r.comment ? { comment: r.comment } : {}),
	...(r.note ? { note: r.note } : {}),
	...(r.by ? { by: r.by } : {}),
	...(r.at != null ? { at: r.at * 1000 } : {}),
	messages: r.messages.map((m) => ({ text: m.text, attachments: m.attachments, ...(m.author ? { author: m.author } : {}), ...(m.at != null ? { at: m.at * 1000 } : {}) })),
	sealed: r.sealed
});

export const toAdminCommunity = (c: AdminCommunityRecord): AdminCommunity => ({
	id: c.id,
	name: c.name,
	owner: c.owner,
	members: c.members,
	reports: c.reports,
	created: c.created_at * 1000,
	...(c.closed ? { closed: { by: c.closed.by, at: c.closed.at * 1000, ...(c.closed.note ? { note: c.closed.note } : {}) } } : {})
});

export const toSignupLink = (l: SignupLinkRecord): SignupLinkInfo => ({
	id: l.id,
	url: l.url,
	expires: l.expires_at,
	usesLeft: Math.max(0, l.usage_limit - l.usage_count)
});

export const toAdminSettings = (s: ServerSettingsRecord): AdminSettings => ({
	signups: s.allow_signups !== 'disabled',
	emailLoginCodes: s.email_login_codes,
	smtpConfigured: s.smtp_configured,
	localCreation: s.community_creation.local,
	foreignCreation: s.community_creation.foreign,
	foreignAllow: s.community_creation.foreign_allow.join(', ')
});

/** The policy the settings form describes; the allowlist is typed as comma separated domains. */
export const creationPolicy = (s: AdminSettings): ServerSettingsRecord['community_creation'] => ({
	local: s.localCreation,
	foreign: s.foreignCreation,
	foreign_allow: s.foreignAllow
		.split(/[,\s;]+/)
		.map((d) => d.trim().toLowerCase())
		.filter(Boolean)
});

export const toBot = (b: BotRecord): BotInfo => ({
	id: b.id,
	username: b.username,
	fid: b.fid,
	name: b.name,
	keys: b.keys.map((k) => ({ id: k.id, name: k.name, hint: k.hint }))
});

export const toPersona = (p: PersonaRecord): PersonaInfo => ({
	pid: p.pid,
	...(p.display_name ? { displayName: p.display_name } : {}),
	...(p.bio ? { bio: p.bio } : {}),
	...(p.avatar ? { avatar: p.avatar } : {}),
	...(p.banner ? { banner: p.banner } : {})
});

/** The username rules of the server, checked early to save a round trip: letters, digits and `. _ % + -`. */
export const validUsername = (name: string): boolean => name.length > 0 && name.length <= 160 && /^[A-Za-z0-9._%+-]+$/.test(name);
