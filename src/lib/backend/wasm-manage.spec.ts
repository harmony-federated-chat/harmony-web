// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type * as W from './wasm-api';
import {
	auditDetail,
	creationRefusal,
	fromRuleSpec,
	modPerms,
	overwritesOf,
	overwritesWire,
	reportItem,
	roleSet,
	toPolicy,
	toRuleSpec
} from './wasm-manage';

const view = (roles: Partial<W.Role>[], me: string, mine: string[], owner = 'owner@x'): W.CommunityView => ({
	community: { id: 'g1', name: 'G', owner },
	channels: [],
	roles: roles.map((r) => ({ name: 'r', position: 0, hoist: false, ...r }) as W.Role),
	me: { community_id: 'g1', fid: me, roles: mine }
});

describe('modPerms (desktop map::perms)', () => {
	it('grants everything to the owner, who is the only one who may delete', () => {
		const p = modPerms(view([{ id: 'g1', permissions: '0' }], 'owner@x', []));
		expect(p.manageCommunity && p.kick && p.ban && p.manageRoles && p.auditLog && p.owner).toBe(true);
	});
	it('grants everything to an administrator, but not ownership', () => {
		const p = modPerms(view([{ id: 'g1', permissions: '0' }, { id: 'r1', permissions: String(2 ** 31) }], 'a@x', ['r1']));
		expect(p.manageRoles).toBe(true);
		expect(p.owner).toBe(false);
	});
	it('reads the bits of @everyone and of the member roles', () => {
		const v = view(
			[
				{ id: 'g1', permissions: String(1 << 10) },
				{ id: 'r1', permissions: String(1 << 13) },
				{ id: 'r2', permissions: String(1 << 8) }
			],
			'm@x',
			['r1']
		);
		const p = modPerms(v);
		expect(p.createInvite).toBe(true);
		expect(p.ban).toBe(true);
		expect(p.manageChannels).toBe(false);
		expect(p.kick).toBe(false);
	});
	it('lets those who manage messages pin, and those who manage channels skip slow mode', () => {
		expect(modPerms(view([{ id: 'g1', permissions: String(1 << 7) }], 'm@x', [])).pinMessages).toBe(true);
		expect(modPerms(view([{ id: 'g1', permissions: String(1 << 8) }], 'm@x', [])).bypassSlowmode).toBe(true);
	});
	it('has nothing without a membership', () => {
		const v = view([], 'm@x', []);
		v.me = null;
		expect(modPerms(v).kick).toBe(false);
	});
});

describe('roleSet (desktop real/roles.rs)', () => {
	const roles: W.Role[] = [
		{ id: 'g1', name: '@everyone', position: 0, hoist: false, permissions: '3' },
		{ id: 'r1', name: 'Mods', position: 5, hoist: true, color: 0xff8000, permissions: String(1 << 9), mentionable: true },
		{ id: 'r2', name: 'Low', position: 2, hoist: false, permissions: '0' }
	];
	it('lists the roles highest first, with colour and bits', () => {
		const s = roleSet('g1', 'owner@x', { community_id: 'g1', fid: 'm@x', roles: ['r1'] }, roles);
		expect(s.roles.map((r) => r.id)).toEqual(['r1', 'r2', 'g1']);
		expect(s.roles[0].color).toEqual([255, 128, 0]);
		expect(s.roles[0].permissions).toBe(512n);
		expect(s.position).toBe(5);
		expect(s.owner).toBe(false);
		expect(s.permissions).toBe(3n | 512n);
	});
	it('puts the owner above every role with every bit', () => {
		const s = roleSet('g1', 'm@x', { community_id: 'g1', fid: 'm@x', roles: [] }, roles);
		expect(s.owner).toBe(true);
		expect(s.position).toBe(2147483647);
		expect(s.permissions).toBe(0xffffffffffffffffn);
	});
});

describe('overwrites', () => {
	it('maps the wire form and back, ignoring other kinds', () => {
		const wire: W.RawOverwrite[] = [
			{ type: 'role', id: 'r1', allow: '1', deny: '2' },
			{ type: 'member', id: 'm@x', allow: '0', deny: '4' }
		];
		const list = overwritesOf([...wire, { type: 'other' as 'role', id: 'z', allow: '0', deny: '0' }]);
		expect(list).toEqual([
			{ kind: 'role', id: 'r1', allow: 1n, deny: 2n },
			{ kind: 'member', id: 'm@x', allow: 0n, deny: 4n }
		]);
		expect(overwritesWire(list)).toEqual(wire);
	});
});

describe('audit and reports', () => {
	it('writes one line about what an entry changed', () => {
		expect(auditDetail(null)).toBe('');
		expect(auditDetail({ name: { old: 'a', new: 'b' }, topic: 'x', gone: { old: null, new: 'y' } })).toBe(
			'name: a -> b, topic: x, gone: none -> y'
		);
	});
	it('maps a report with its evidence', () => {
		const r = reportItem({
			id: 'p1',
			community_id: 'g1',
			channel_id: 'c1',
			reporter: 'a@x',
			reason: 'spam',
			status: 'open',
			comment: null,
			created_at: 5,
			evidence_view: { message_id: 'm1', author: 'b@x', text: 'buy' }
		});
		expect(r).toMatchObject({ id: 'p1', community: 'g1', channel: 'c1', message: 'm1', author: 'b@x', evidence: 'buy', comment: '' });
	});
	it('maps a report without readable evidence', () => {
		const r = reportItem({ id: 'p2', channel_id: 'c1', reporter: 'a@x', reason: 'spam', status: 'open', evidence_view: null });
		expect(r.message).toBeUndefined();
		expect(r.author).toBeUndefined();
		expect(r.community).toBe('');
	});
});

describe('content rules and the creation policy', () => {
	it('converts a rule both ways', () => {
		const raw: W.RawRule = { id: 'x', name: 'N', kind: 'regex', patterns: ['a+'], actions: ['block', 'flag'] };
		const spec = toRuleSpec(raw);
		expect(spec).toEqual({ id: 'x', name: 'N', regex: true, patterns: ['a+'], block: true, flag: true });
		expect(fromRuleSpec({ ...spec, regex: false, flag: false })).toMatchObject({ kind: 'keyword', actions: ['block'], case_sensitive: false });
	});
	it('says why another server refuses', () => {
		expect(creationRefusal({ local: '', foreign: 'everyone', foreign_allow: [] }, 'a.org')).toBeNull();
		expect(creationRefusal({ local: '', foreign: 'allowlist', foreign_allow: ['A.org'] }, 'a.org')).toBeNull();
		expect(creationRefusal({ local: '', foreign: 'allowlist', foreign_allow: [] }, 'a.org')).toBe(
			'This server only hosts communities for some other servers, not yours.'
		);
		expect(creationRefusal({ local: '', foreign: 'nobody', foreign_allow: [] }, 'a.org')).toBe(
			"This server doesn't host communities for other servers."
		);
	});
});

describe('which servers may take part in a community', () => {
	it('is taken as the server keeps it', () => {
		expect(toPolicy({ mode: 'allowlist', domains: ['a.test'] })).toEqual({ mode: 'allowlist', domains: ['a.test'] });
		expect(toPolicy({ mode: 'blocklist', domains: [] })).toEqual({ mode: 'blocklist', domains: [] });
	});

	it('is open when the server says nothing, and closed when it says what is not known', () => {
		expect(toPolicy(undefined)).toEqual({ mode: 'open', domains: [] });
		expect(toPolicy({ mode: 'strict', domains: ['a.test'] })).toEqual({ mode: 'allowlist', domains: ['a.test'] });
	});
});
