// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Notification settings (harmony-chat §2.21.3): what wakes the member per community and per
// channel, and mutes. Port of the desktop's `notif.rs`: the effective level, what a badge shows
// and what a menu choice sends.

export type Level = 'all' | 'mentions' | 'none';

/** The setting of one community or channel; a null level inherits. `mutedUntil` is in ms. */
export interface Setting {
	level: Level | null;
	mutedUntil: number | null;
}

export type Scope = 'community' | 'channel';

/** One change, as the host announces it to the member's other devices. */
export interface Change {
	scope: Scope;
	id: string;
	setting: Setting;
}

/** Muted at `now`: a past value is as good as none (§2.21.3). */
export function muted(s: Setting, now: number): boolean {
	return s.mutedUntil !== null && s.mutedUntil > now;
}

/** The level of a channel: its own, else its community's, else the default (`mentions`; `all`
 * for a DM, which has no community). */
export function effectiveLevel(channel: Setting, community: Setting | null): Level {
	return channel.level ?? community?.level ?? (community ? 'mentions' : 'all');
}

/** What a badge shows: a muted scope, or `none`, hides plain unread; mentions still show. */
export function badge(unread: number, mentions: number, level: Level, isMuted: boolean): [number, number] {
	return isMuted || level === 'none' ? [0, mentions] : [unread, mentions];
}

const NONE: Setting = { level: null, mutedUntil: null };

/** Every setting of the member; ids are community or channel (and DM) ids. */
export class Settings {
	communities = $state<Record<string, Setting>>({});
	channels = $state<Record<string, Setting>>({});

	apply(c: Change) {
		const map = c.scope === 'community' ? this.communities : this.channels;
		if (c.setting.level === null && c.setting.mutedUntil === null) delete map[c.id];
		else map[c.id] = c.setting;
	}

	community(id: string): Setting {
		return this.communities[id] ?? NONE;
	}

	channel(id: string): Setting {
		return this.channels[id] ?? NONE;
	}

	/** The level that counts for a channel (`community` is null for a DM). */
	levelOf(channel: string, community: string | null): Level {
		return effectiveLevel(this.channel(channel), community ? this.community(community) : null);
	}

	/** A mute on the channel or on its community silences it. */
	mutedIn(channel: string, community: string | null, now: number): boolean {
		return muted(this.channel(channel), now) || (community !== null && muted(this.community(community), now));
	}

	/** What the badge of a channel or DM shows: [unread, mentions]. */
	channelBadge(channel: string, community: string | null, [unread, mentions]: [number, number], now: number): [number, number] {
		return badge(unread, mentions, this.levelOf(channel, community), this.mutedIn(channel, community, now));
	}
}

/** "Until I unmute": far in the future. */
export const FOREVER = 253_402_300_799_000;

/** A change to a setting: a missing field stays, `null` clears it. */
export interface Update {
	level?: Level | null;
	muted_until?: number | null;
}

export type MuteFor = { minutes: number } | { hours: number } | 'forever';

/** A choice in the notification menu: a level (null follows the community or the default), a
 * mute or unmuting. */
export type Choice = { level: Level | null } | { mute: MuteFor } | 'unmute';

/** The mutes the menu offers. */
export const MUTES: [MuteFor, string][] = [
	[{ minutes: 15 }, 'Mute for 15 minutes'],
	[{ hours: 1 }, 'Mute for 1 hour'],
	[{ hours: 8 }, 'Mute for 8 hours'],
	[{ hours: 24 }, 'Mute for 24 hours'],
	['forever', 'Mute until I unmute']
];

export function updateFor(choice: Choice, now: number): Update {
	if (choice === 'unmute') return { muted_until: null };
	if ('level' in choice) return { level: choice.level };
	const m = choice.mute;
	if (m === 'forever') return { muted_until: FOREVER };
	if ('minutes' in m) return { muted_until: now + m.minutes * 60_000 };
	return { muted_until: now + m.hours * 3_600_000 };
}

/** "Muted for 5 more min" style text for the dialog, from the time left. */
export function muteNote(until: number, now: number): string {
	if (until >= FOREVER) return 'Muted until you unmute';
	const mins = Math.floor((Math.max(until - now, 0) + 59_999) / 60_000);
	return mins < 60 ? `Muted for ${mins} more min` : `Muted for ${Math.floor((mins + 59) / 60)} more h`;
}
