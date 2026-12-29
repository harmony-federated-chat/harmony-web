// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The tab choice of the desktop's `moderation.rs` (`ModState::new`, `view_moderation.rs`).
import { describe, expect, it } from 'vitest';
import { NO_PERMS, communityMenu, firstTab, modTabs, settingsTabs } from './moderation';
import type { ModPerms } from '../backend/types';

/** What opens each tab; `overview` (name and pictures, leaving) is everyone's. */
const NEEDS = {
	reports: 'reports',
	audit: 'auditLog',
	rules: 'manageCommunity',
	channels: 'manageChannels',
	servers: 'manageCommunity',
	roles: 'manageRoles',
	expressions: 'manageExpressions',
	webhooks: 'manageWebhooks'
} as const;

/** Every combination of the permissions that open something in a community. */
function* everyone(): Generator<ModPerms> {
	const keys = [...Object.values(NEEDS), 'createInvite', 'kick', 'ban', 'owner'] as const;
	for (let bits = 0; bits < 1 << keys.length; bits++) {
		yield { ...NO_PERMS, ...Object.fromEntries(keys.map((k, i) => [k, !!(bits & (1 << i))])) };
	}
}

describe('community settings and moderation', () => {
	it('split the tabs between them, each tab for exactly those with its permission', () => {
		for (const p of everyone()) {
			const expected = Object.entries(NEEDS)
				.filter(([, perm]) => p[perm])
				.map(([tab]) => tab);
			expect(['overview', ...expected].sort()).toEqual([...settingsTabs(p), ...modTabs(p)].sort());
		}
	});

	it('keep reports, audit log, rules and slow mode under moderation, the rest under settings', () => {
		const all = { ...NO_PERMS, reports: true, auditLog: true, manageCommunity: true, manageChannels: true, manageRoles: true, manageExpressions: true, manageWebhooks: true };
		expect(modTabs(all)).toEqual(['reports', 'audit', 'rules', 'channels']);
		expect(settingsTabs(all)).toEqual(['overview', 'roles', 'expressions', 'webhooks', 'servers']);
	});

	it('open moderation on the first tab the user may use', () => {
		expect(firstTab({ ...NO_PERMS, manageChannels: true })).toBe('channels');
		expect(firstTab({ ...NO_PERMS, auditLog: true, manageChannels: true })).toBe('audit');
		expect(firstTab({ ...NO_PERMS, manageRoles: true, kick: true, ban: true })).toBeNull();
	});
});

describe('the menu under the community name', () => {
	it('offers each thing only to those who may', () => {
		expect(communityMenu(NO_PERMS)).toEqual(['settings', 'leave']);
		expect(communityMenu({ ...NO_PERMS, createInvite: true })).toEqual(['invite', 'settings', 'leave']);
		expect(communityMenu({ ...NO_PERMS, manageChannels: true })).toEqual(['channel', 'moderation', 'settings', 'leave']);
		expect(communityMenu({ ...NO_PERMS, reports: true })).toEqual(['moderation', 'settings', 'leave']);
		// Roles, emoji and webhooks are settings, and kicking has no screen of its own.
		expect(communityMenu({ ...NO_PERMS, manageRoles: true, manageExpressions: true, manageWebhooks: true, kick: true, ban: true })).toEqual(['settings', 'leave']);
	});
});
