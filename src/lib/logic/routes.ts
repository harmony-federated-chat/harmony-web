// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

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
	const route = next ? parseRoute(next) : null;
	return route?.kind === 'invite' ? `/invite/${enc(route.code)}/signup` : null;
}
