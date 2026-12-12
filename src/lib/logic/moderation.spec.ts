// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The tab choice of the desktop's `moderation.rs` (`ModState::new`, `view_moderation.rs`).
import { describe, expect, it } from 'vitest';
import { NO_PERMS, firstTab, modTabs } from './moderation';

describe('moderation tabs', () => {
	it('shows a tab only to those with its permission', () => {
		expect(modTabs(NO_PERMS)).toEqual([]);
		expect(modTabs({ ...NO_PERMS, manageRoles: true })).toEqual(['roles']);
		expect(modTabs({ ...NO_PERMS, reports: true, auditLog: true, manageCommunity: true, manageChannels: true, manageRoles: true, manageExpressions: true, manageWebhooks: true })).toEqual([
			'reports',
			'audit',
			'rules',
			'channels',
			'roles',
			'expressions',
			'webhooks'
		]);
	});

	it('opens on the first tab the user may use', () => {
		expect(firstTab({ ...NO_PERMS, manageRoles: true })).toBe('roles');
		expect(firstTab({ ...NO_PERMS, auditLog: true, manageRoles: true })).toBe('audit');
		expect(firstTab(NO_PERMS)).toBeNull();
	});
});
