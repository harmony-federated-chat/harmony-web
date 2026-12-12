// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// When the browser notifies about a message (harmony-chat §2.21.3). The desktop has no system
// notifications; the web client follows its notification settings: a muted community or channel
// is silent, `none` never notifies, `mentions` only for a mention, `all` for every message. A
// conversation that is open in a focused tab never notifies. Push messages while the tab is
// closed are not part of this (the mobile and PWA step).
import type { Level } from './notif.svelte';

export type Permission = NotificationPermission | 'unsupported';

export interface NotifyInput {
	permission: Permission;
	/** The message is the user's own. */
	own: boolean;
	level: Level;
	muted: boolean;
	/** The message mentions the user (by name, role or everyone). */
	mention: boolean;
	/** The conversation is open in a tab that has the focus. */
	watching: boolean;
}

export function shouldNotify(i: NotifyInput): boolean {
	if (i.permission !== 'granted' || i.own || i.watching || i.muted) return false;
	if (i.level === 'none') return false;
	return i.level === 'all' || i.mention;
}

/** The permission now, 'unsupported' where there is no Notification API. */
export function permission(): Permission {
	return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}
