// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The two screens of running a community, by permission (desktop `moderation.rs`,
 * `view_moderation.rs`): community settings and moderation, and the menu that leads to them. */

import type { ModPerms } from '../backend/types';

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

export type ModTab = 'reports' | 'audit' | 'rules' | 'channels' | 'overview' | 'roles' | 'expressions' | 'webhooks' | 'servers';

export type Screen = 'moderation' | 'settings';

/** The tab labels, as the desktop's navigation shows them. */
export const TAB_LABELS: Record<ModTab, string> = {
	reports: 'Reports',
	audit: 'Audit log',
	rules: 'Auto-moderation',
	channels: 'Slow mode',
	overview: 'Name and pictures',
	roles: 'Roles',
	expressions: 'Emoji & stickers',
	webhooks: 'Webhooks',
	servers: 'Servers'
};

const tabsFor = (all: [ModTab, boolean][]): ModTab[] => all.filter(([, on]) => on).map(([t]) => t);

/** The tabs of moderation this user sees, in the desktop's order. */
export const modTabs = (p: ModPerms): ModTab[] =>
	tabsFor([
		['reports', p.reports],
		['audit', p.auditLog],
		['rules', p.manageCommunity],
		['channels', p.manageChannels]
	]);

/** The tabs of community settings. Name and pictures is everyone's: it says who may change them. */
export const settingsTabs = (p: ModPerms): ModTab[] =>
	tabsFor([
		['overview', true],
		['roles', p.manageRoles],
		['expressions', p.manageExpressions],
		['webhooks', p.manageWebhooks],
		['servers', p.manageCommunity]
	]);

export const firstTab = (p: ModPerms): ModTab | null => modTabs(p)[0] ?? null;

export type CommunityAction = 'invite' | 'channel' | 'moderation' | 'settings' | 'leave';

/** What the menu under the community's name offers, in its order. */
export function communityMenu(p: ModPerms): CommunityAction[] {
	const all: [CommunityAction, boolean][] = [
		['invite', p.createInvite],
		['channel', p.manageChannels],
		['moderation', modTabs(p).length > 0],
		['settings', true],
		['leave', true]
	];
	return all.filter(([, on]) => on).map(([a]) => a);
}
