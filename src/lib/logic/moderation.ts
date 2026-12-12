// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The Moderate screen's tabs by permission (desktop `moderation.rs`, `view_moderation.rs`). */

import type { ModPerms } from '../backend/types';

export { anyPerms } from '../backend/wasm-manage';

export const NO_PERMS: ModPerms = {
	auditLog: false,
	reports: false,
	manageCommunity: false,
	manageChannels: false,
	kick: false,
	ban: false,
	manageRoles: false,
	bypassSlowmode: false,
	manageExpressions: false,
	pinMessages: false,
	manageMessages: false,
	mentionEveryone: false,
	owner: false,
	createInvite: false,
	manageWebhooks: false,
	createThreads: false,
	sendInThreads: false,
	manageThreads: false,
	postAnnouncements: false
};

export type ModTab = 'reports' | 'audit' | 'rules' | 'channels' | 'roles' | 'expressions' | 'webhooks';

const ALL_TABS: ModTab[] = ['reports', 'audit', 'rules', 'channels', 'roles', 'expressions', 'webhooks'];

/** The tab labels, as the desktop's navigation shows them. */
export const TAB_LABELS: Record<ModTab, string> = {
	reports: 'Reports',
	audit: 'Audit log',
	rules: 'Auto-moderation',
	channels: 'Slow mode',
	roles: 'Roles',
	expressions: 'Emoji & stickers',
	webhooks: 'Webhooks'
};

/** All the tabs are built (kept for the tests of `modTabs`). */
export const AVAILABLE_TABS: ModTab[] = ALL_TABS;

/** The tabs this user sees, in the desktop's order, among `available`. */
export function modTabs(p: ModPerms, available: ModTab[] = ALL_TABS): ModTab[] {
	const all: [ModTab, boolean][] = [
		['reports', p.reports],
		['audit', p.auditLog],
		['rules', p.manageCommunity],
		['channels', p.manageChannels],
		['roles', p.manageRoles],
		['expressions', p.manageExpressions],
		['webhooks', p.manageWebhooks]
	];
	return all.filter(([t, on]) => on && available.includes(t)).map(([t]) => t);
}

export const firstTab = (p: ModPerms, available: ModTab[] = ALL_TABS): ModTab | null => modTabs(p, available)[0] ?? null;
