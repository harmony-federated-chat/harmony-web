// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Category, Channel } from '../backend/types';

export const ME = '@me';

export type Route =
	| { kind: 'home' }
	| { kind: 'login' }
	| { kind: 'callback' }
	| { kind: 'settings' }
	| { kind: 'invite'; code: string }
	| { kind: 'dm-home' }
	| { kind: 'dm'; dmId: string }
	| { kind: 'community'; communityId: string }
	| { kind: 'channel'; communityId: string; channelId: string }
	| { kind: 'unknown' };

/** The pages of one's own settings. */
export type SettingsSection = 'account' | 'personas' | 'backup' | 'sessions' | 'approve' | 'appearance' | 'bots' | 'admin' | 'servers';

/** The page an address of the settings asks for: `#security` is Security, as it was. */
export const settingsSection = (hash: string): SettingsSection =>
	hash === '#personas' ? 'personas' : hash === '#security' ? 'backup' : 'account';

/** Where "Back to chat" leads: the place in the chat that the settings were opened from. */
export const backFromSettings = (from: URL | undefined): string | null =>
	from?.pathname.startsWith('/channels/') ? from.pathname + from.search : null;

const enc = encodeURIComponent;

export const channelPath = (communityId: string, channelId: string) =>
	`/channels/${enc(communityId)}/${enc(channelId)}`;
/** A channel with a thread open in its thread lane. */
export const threadPath = (communityId: string, channelId: string, threadId: string) =>
	`${channelPath(communityId, channelId)}?thread=${enc(threadId)}`;
export const communityPath = (communityId: string) => `/channels/${enc(communityId)}`;
export const dmPath = (dmId?: string) => (dmId ? `/channels/${ME}/${enc(dmId)}` : `/channels/${ME}`);

export function parseRoute(pathname: string): Route {
	const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
	const [a, b, c] = parts;
	if (parts.length === 0) return { kind: 'home' };
	if (a === 'login' && parts.length === 1) return { kind: 'login' };
	if (a === 'auth' && b === 'callback' && parts.length === 2) return { kind: 'callback' };
	if (a === 'settings') return { kind: 'settings' };
	if (a === 'invite' && b && parts.length === 2) return { kind: 'invite', code: b };
	if (a === 'channels' && b && parts.length <= 3) {
		if (b === ME) return c ? { kind: 'dm', dmId: c } : { kind: 'dm-home' };
		return c ? { kind: 'channel', communityId: b, channelId: c } : { kind: 'community', communityId: b };
	}
	return { kind: 'unknown' };
}

/** For a sign-in that started at an invite link (`next`): the server's own invite page, where
 * someone without an account can make one. */
export function inviteSignupPath(next: string | null): string | null {
	// A link with a query names another server's invite: its code makes no account here.
	const route = next && !next.includes('?') ? parseRoute(next) : null;
	return route?.kind === 'invite' ? `/invite/${enc(route.code)}/signup` : null;
}

/** What a person types or pastes to join: a bare code, or a link `https://<server>/invite/<code>`.
 * `host` names the server of the link when it is none of `homeHosts` (the home server's domain and
 * the host of the page); a bare code is the home server's. As the desktop's `parse_invite`. */
export function parseInvite(input: string, homeHosts: string[]): { code: string; host: string | null } {
	const text = input.trim();
	const m = /\/invite\/([^/?#\s]+)/.exec(text);
	if (!m) return { code: text, host: null };
	const code = decodeURIComponent(m[1]);
	let url: URL;
	try {
		url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
	} catch {
		return { code, host: null };
	}
	const authority = url.host.toLowerCase();
	const name = url.hostname.toLowerCase();
	if (homeHosts.some((h) => h.toLowerCase() === authority || h.toLowerCase() === name)) return { code, host: null };
	// A server reached over HTTPS names itself with its port; a plain-HTTP development server does not.
	return { code, host: url.protocol === 'https:' ? authority : name };
}

/** The page of an invite, on this app, for the invite of `host` (`null`: the home server). */
export function invitePath(code: string, host: string | null): string {
	return `/invite/${enc(code)}${host ? `?host=${encodeURIComponent(host)}` : ''}`;
}

/** Where picking a community leads: its first channel. */
export function communityEntry(communityId: string, s: { categories: Category[]; channels: Channel[] } | undefined): string {
	const cats = s ? [...s.categories].sort((a, b) => a.position - b.position) : [];
	const ordered = cats.flatMap((c) => s!.channels.filter((ch) => ch.categoryId === c.id).sort((a, b) => a.position - b.position));
	const first = ordered[0] ?? s?.channels[0];
	return first ? channelPath(communityId, first.id) : `/channels/${communityId}`;
}
