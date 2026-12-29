// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Mapping of community management objects: permissions, roles, overwrites, audit log, reports,
 * content rules, webhooks (desktop `real/map.rs`, `real/roles.rs`, `real/moderation.rs`). */

import type * as W from './wasm-api';
import type { AuditItem, FederationPolicy, ModPerms, Overwrite, ReportItem, RoleInfo, RoleSet, RuleSpec, WebhookInfo } from './types';

const bit = (n: number) => 1n << BigInt(n);
export const ADMINISTRATOR = bit(31);

const num = (s: string | undefined): bigint => {
	try {
		return BigInt(s ?? '0');
	} catch {
		return 0n;
	}
};

/** What the caller may do in a community (desktop `map::perms`). */
export function modPerms(view: W.CommunityView): ModPerms {
	const none: ModPerms = {
		auditLog: false, reports: false, manageCommunity: false, manageChannels: false, kick: false, ban: false,
		manageRoles: false, bypassSlowmode: false, manageExpressions: false, pinMessages: false, manageMessages: false,
		mentionEveryone: false, owner: false, createInvite: false, manageWebhooks: false,
		createThreads: false, sendInThreads: false, manageThreads: false, postAnnouncements: false
	};
	const me = view.me;
	if (!me) return none;
	let bits = 0n;
	for (const r of view.roles ?? []) if (r.id === view.community.id || me.roles.includes(r.id)) bits |= num(r.permissions);
	const owner = view.community.owner === me.fid;
	if (owner || (bits & ADMINISTRATOR) !== 0n) {
		return { ...(Object.fromEntries(Object.keys(none).map((k) => [k, true])) as unknown as ModPerms), muteMembers: true, deafenMembers: true, moveMembers: true, owner };
	}
	const has = (n: number) => (bits & bit(n)) !== 0n;
	return {
		auditLog: has(17),
		reports: has(16),
		manageCommunity: has(11),
		manageChannels: has(8),
		kick: has(12),
		ban: has(13),
		manageRoles: has(9),
		bypassSlowmode: has(7) || has(8),
		manageExpressions: has(24),
		// Moderators who can delete messages may pin them too (spec §2.17).
		pinMessages: has(25) || has(7),
		manageMessages: has(7),
		mentionEveryone: has(6),
		owner: false,
		createInvite: has(10),
		manageWebhooks: has(30),
		createThreads: has(26),
		sendInThreads: has(27),
		manageThreads: has(28),
		postAnnouncements: has(29),
		muteMembers: has(21),
		deafenMembers: has(22),
		moveMembers: has(23)
	};
}

/** Whether the screen has anything to show (desktop `ModPerms::any`). */
export const anyPerms = (p: ModPerms): boolean =>
	p.auditLog || p.reports || p.manageCommunity || p.manageChannels || p.kick || p.ban || p.manageRoles || p.manageExpressions || p.manageWebhooks;

function roleInfo(r: W.Role): RoleInfo {
	const c = r.color ?? 0;
	return {
		id: r.id,
		name: r.name,
		color: c ? [(c >> 16) & 255, (c >> 8) & 255, c & 255] : null,
		position: r.position,
		permissions: num(r.permissions),
		hoist: r.hoist,
		mentionable: r.mentionable ?? false
	};
}

/** The roles, highest first, and where `me` stands (desktop `real/roles.rs role_set`). */
export function roleSet(community: string, owner: string, me: W.Member, roles: W.Role[]): RoleSet {
	const list = roles.map(roleInfo).sort((a, b) => b.position - a.position);
	const isOwner = me.fid === owner;
	const mine = list.filter((r) => r.id === community || me.roles.includes(r.id));
	const bits = mine.reduce((a, r) => a | r.permissions, 0n);
	return {
		community,
		owner: isOwner,
		position: isOwner ? 2147483647 : mine.reduce((m, r) => Math.max(m, r.position), 0),
		permissions: isOwner || (bits & ADMINISTRATOR) !== 0n ? 0xffffffffffffffffn : bits,
		roles: list
	};
}

export const colorBits = ([r, g, b]: [number, number, number]): number => (r << 16) | (g << 8) | b;

export function overwritesOf(list: W.RawOverwrite[] | undefined): Overwrite[] {
	return (list ?? [])
		.filter((o) => o.type === 'role' || o.type === 'member')
		.map((o) => ({ kind: o.type, id: o.id, allow: num(o.allow), deny: num(o.deny) }));
}

export const overwritesWire = (list: Overwrite[]): W.RawOverwrite[] =>
	list.map((o) => ({ type: o.kind, id: o.id, allow: o.allow.toString(), deny: o.deny.toString() }));

/** One line about what an audit entry changed. */
export function auditDetail(changes: unknown): string {
	if (!changes || typeof changes !== 'object') return '';
	const show = (v: unknown) => (typeof v === 'string' ? v : v === null ? 'none' : JSON.stringify(v));
	return Object.entries(changes as Record<string, unknown>)
		.map(([k, v]) => {
			const o = v as { old?: unknown; new?: unknown } | null;
			return o && typeof o === 'object' && 'old' in o && 'new' in o ? `${k}: ${show(o.old)} -> ${show(o.new)}` : `${k}: ${show(v)}`;
		})
		.join(', ');
}

export function auditItem(e: W.RawAudit): AuditItem {
	const item: AuditItem = { id: e.id, actor: e.actor, action: e.action, detail: auditDetail(e.changes), at: e.created_at ?? 0 };
	if (e.target_id) item.target = e.target_id;
	if (e.reason) item.reason = e.reason;
	return item;
}

export function reportItem(r: W.RawReport): ReportItem {
	const v = r.evidence_view;
	const out: ReportItem = {
		id: r.id,
		community: r.community_id ?? '',
		channel: r.channel_id,
		reporter: r.reporter,
		reason: r.reason,
		comment: r.comment ?? '',
		status: r.status,
		createdAt: r.created_at ?? 0
	};
	if (v?.message_id) out.message = v.message_id;
	if (v) out.author = v.author;
	if (r.automod_rule) out.rule = r.automod_rule;
	if (v) out.evidence = v.text;
	return out;
}

export const toRuleSpec = (r: W.RawRule): RuleSpec => ({
	id: r.id,
	name: r.name,
	regex: r.kind === 'regex',
	patterns: r.patterns,
	block: r.actions.includes('block'),
	flag: r.actions.includes('flag')
});

export function fromRuleSpec(s: RuleSpec): W.RawRule {
	const actions: ('block' | 'flag')[] = [];
	if (s.block) actions.push('block');
	if (s.flag) actions.push('flag');
	return { id: s.id, name: s.name, kind: s.regex ? 'regex' : 'keyword', patterns: s.patterns, case_sensitive: false, actions, timeout_seconds: null, exempt_roles: [] };
}

export const toWebhook = (w: W.RawWebhook): WebhookInfo => {
	const out: WebhookInfo = { id: w.id, community: w.community_id, channel: w.channel_id, name: w.name };
	if (w.avatar_url) out.avatarUrl = w.avatar_url;
	return out;
};

/** Why another server won't host a community of ours, from its advertised policy (core `foreign_refusal`). */
export function creationRefusal(policy: { local?: string; foreign: string; foreign_allow: string[] }, homeDomain: string): string | null {
	if (policy.foreign === 'everyone') return null;
	if (policy.foreign === 'allowlist') {
		return policy.foreign_allow.some((d) => d.toLowerCase() === homeDomain.toLowerCase())
			? null
			: 'This server only hosts communities for some other servers, not yours.';
	}
	return "This server doesn't host communities for other servers.";
}

/** A community's federation policy. A server that says nothing lets every server in; a mode this
 * app does not know counts as the strictest one, as the server reads it. */
export const toPolicy = (p: W.Community['federation_policy']): FederationPolicy => {
	if (!p) return { mode: 'open', domains: [] };
	return { mode: p.mode === 'open' || p.mode === 'blocklist' ? p.mode : 'allowlist', domains: [...p.domains] };
};
