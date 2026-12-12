// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Mappers of the account's settings the chat client keeps on the server: notification settings,
// read receipts, who may message the user and personal invite links (desktop `real/map.rs`).
import type { DmInvite, DmPrivacy, NotifSettings, ReceiptSettings } from './types';
import type * as W from './wasm-api';

export const toSetting = (s: W.NotificationSetting): NotifSettings['channels'][string] => ({ level: s.level ?? null, mutedUntil: s.muted_until ?? null });

export function toNotifSettings(s: W.NotificationSettings): NotifSettings {
	const out: NotifSettings = { communities: {}, channels: {} };
	for (const c of s.communities) if (c.community_id) out.communities[c.community_id] = toSetting(c);
	for (const c of s.channels) if (c.channel_id) out.channels[c.channel_id] = toSetting(c);
	return out;
}

export const toPrivacy = (s: W.DmSettings): DmPrivacy => ({ dmFrom: s.dm_from, communities: { ...s.communities } });

export const toReceiptSettings = (p: W.ReadReceiptPrefs): ReceiptSettings => ({ send: p.send, overrides: { ...p.overrides } });

/** A personal invite: its link is on the server the web app is served from. */
export const toDmInvite = (i: W.RawInvite, origin: string): DmInvite => ({
	code: i.code,
	link: `${origin.replace(/\/+$/, '')}/invite/${i.code}`,
	expiresAt: i.expires_at ?? null,
	uses: i.uses ?? 0,
	maxUses: i.max_uses ?? null
});
