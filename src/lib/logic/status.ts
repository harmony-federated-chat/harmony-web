// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Custom status and activities (chat spec §2.19), ported from the desktop's `status.rs`: how
 * long a status lasts, what the dialog's form turns into, and what a status looks like as a
 * line of text. Pure; the dialog is `StatusDialog.svelte`.
 */

import type { Presence } from '../backend/types';
import { parseToken } from './expressions';

/** A presence in words. `offline` is what one chooses as Invisible; others only see Offline. */
export function presenceWord(presence: Presence, own = false): string {
	if (presence === 'offline') return own ? 'Invisible' : 'Offline';
	return { online: 'Online', idle: 'Idle', dnd: 'Do not disturb' }[presence];
}

/** The longest custom status or activity text (spec §2.19.2). */
export const MAX_TEXT = 128;
const MINUTE = 60_000;
const DAY = 86_400_000;

/** `host`: the server whose status named the community emoji, where its picture is (none: the own). */
export type StatusEmoji = { unicode: string } | { custom: { communityId: string; id: string; name: string; host?: string } };
export type ActivityKind = 'playing' | 'listening' | 'watching' | 'working_on';

export interface CustomStatus {
	emoji?: StatusEmoji | null;
	text: string;
	/** When it ends (ms); none: never. */
	expiresAt?: number;
}
export interface Activity {
	kind: ActivityKind;
	text: string;
}
/** What somebody wrote about themselves besides their presence. */
export interface UserStatus {
	custom: CustomStatus | null;
	activity: Activity | null;
}

export const noStatus = (): UserStatus => ({ custom: null, activity: null });

export const ACTIVITY_KINDS: { id: ActivityKind; label: string }[] = [
	{ id: 'playing', label: 'Playing' },
	{ id: 'listening', label: 'Listening to' },
	{ id: 'watching', label: 'Watching' },
	{ id: 'working_on', label: 'Working on' }
];
const kindLabel = (kind: ActivityKind) => ACTIVITY_KINDS.find((k) => k.id === kind)?.label ?? '';

/** "Clear after" in the dialog. */
export type Expiry = '30m' | '1h' | '4h' | 'today' | 'never';
export const EXPIRIES: { id: Expiry; label: string }[] = [
	{ id: '30m', label: '30 minutes' },
	{ id: '1h', label: '1 hour' },
	{ id: '4h', label: '4 hours' },
	{ id: 'today', label: 'Today' },
	{ id: 'never', label: "Don't clear" }
];

/** When the status ends if saved at `now`; `offsetMin` is the local UTC offset in minutes. */
export function expiryAt(expiry: Expiry, now: number, offsetMin: number): number | undefined {
	switch (expiry) {
		case '30m':
			return now + 30 * MINUTE;
		case '1h':
			return now + 60 * MINUTE;
		case '4h':
			return now + 240 * MINUTE;
		case 'today': {
			const off = offsetMin * MINUTE;
			return (Math.floor((now + off) / DAY) * DAY + DAY) - off;
		}
		default:
			return undefined;
	}
}

/** What a plain-text line shows for an emoji: itself, or `:name:`. */
export const glyph = (e: StatusEmoji) => ('unicode' in e ? e.unicode : `:${e.custom.name}:`);

/** The one line under a name as emoji and text: the custom status (unless its time has passed),
 * else the activity ("Playing Chess"). */
export function statusParts(s: UserStatus, now: number): { emoji: StatusEmoji | null; text: string } | null {
	const c = s.custom;
	if (c && (c.expiresAt === undefined || c.expiresAt > now)) return { emoji: c.emoji ?? null, text: c.text };
	return s.activity ? { emoji: null, text: `${kindLabel(s.activity.kind)} ${s.activity.text}` } : null;
}

/** The same as plain text. */
export function statusLine(s: UserStatus, now: number): string | null {
	const p = statusParts(s, now);
	return p && [p.emoji ? glyph(p.emoji) : '', p.text].filter(Boolean).join(' ');
}

/** The status emoji of what the picker gave: a Unicode emoji, or a `<:name:id>` token with the
 * community of `groups` that the emoji is from. */
export function pickedEmoji(emoji: string, groups: { communityId: string; emoji: { id: string }[] }[]): StatusEmoji {
	const t = parseToken(emoji);
	const from = t && groups.find((g) => g.emoji.some((e) => e.id === t.id));
	return t && from ? { custom: { communityId: from.communityId, id: t.id, name: t.name } } : { unicode: emoji };
}

/** The fields of the "Set status" dialog. */
export interface StatusForm {
	emoji: StatusEmoji | null;
	text: string;
	expiry: Expiry;
	kind: ActivityKind | null;
	activityText: string;
}

export const emptyForm = (): StatusForm => ({ emoji: null, text: '', expiry: 'never', kind: null, activityText: '' });

/** The form for an existing status. A running expiry is shown as "Don't clear" (the form
 * offers only fixed durations); saving again restarts it. */
export function formFromStatus(s: UserStatus): StatusForm {
	return {
		...emptyForm(),
		emoji: s.custom?.emoji ?? null,
		text: s.custom?.text ?? '',
		kind: s.activity?.kind ?? null,
		activityText: s.activity?.text ?? ''
	};
}

/** How many characters the text may still have (negative: too long). */
export const charsLeft = (f: StatusForm) => MAX_TEXT - [...f.text].length;

/** What Save sends (the whole status: a part left empty is cleared), or why it cannot. */
export function toStatus(f: StatusForm, now: number, offsetMin: number): UserStatus | { error: string } {
	const text = f.text.trim();
	if ([...text].length > MAX_TEXT) return { error: `The status can have at most ${MAX_TEXT} characters.` };
	const custom: CustomStatus | null =
		f.emoji || text
			? { emoji: f.emoji, text, ...(f.expiry === 'never' ? {} : { expiresAt: expiryAt(f.expiry, now, offsetMin) }) }
			: null;
	let activity: Activity | null = null;
	if (f.kind) {
		const t = f.activityText.trim();
		if (!t) return { error: 'Write what the activity is, or choose none.' };
		if ([...t].length > MAX_TEXT) return { error: `The activity can have at most ${MAX_TEXT} characters.` };
		activity = { kind: f.kind, text: t };
	}
	return { custom, activity };
}
