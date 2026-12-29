// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Blocking other servers (administration) and a community's own choice of servers. */

import type { FederationPolicy } from '../backend/types';

/** A domain as typed, in the form the server compares: lowercase, without `https://` around it, an
 * international name in its ASCII form; a port stays. `null` when it is no domain name. */
export function cleanDomain(typed: string): string | null {
	const text = typed.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
	const at = /^([^\s/\\?#@:*%[\]]+)(:\d{1,5})?$/.exec(text);
	if (!at) return null;
	let host: string;
	try {
		host = new URL(`http://${at[1]}`).hostname;
	} catch {
		return null;
	}
	const labels = host.split('.');
	const named = labels.length > 1 && labels.every((l) => /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$/.test(l));
	return named && host.length <= 253 ? host + (at[2] ?? '') : null;
}

/** Whether people of `domain` may take part in a community of the server `home` (the server's
 * `federation::policy`): its own always may, and an entry without a port covers every port. */
export function permits(policy: FederationPolicy, home: string, domain: string): boolean {
	const host = domain.toLowerCase();
	if (host === home.toLowerCase() || policy.mode === 'open') return true;
	const listed = policy.domains.includes(host) || policy.domains.includes(host.replace(/:\d+$/, ''));
	return policy.mode === 'blocklist' ? !listed : listed;
}

/** How many of the members (by their servers) may take part under `now` but not under `next`. */
export const shutOut = (members: string[], home: string, now: FederationPolicy, next: FederationPolicy): number =>
	members.filter((d) => permits(now, home, d) && !permits(next, home, d)).length;
