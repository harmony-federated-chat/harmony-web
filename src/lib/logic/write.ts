// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// "Write to somebody" (UX 2a): an address `name@server`, with the people one knows as suggestions.
// One person opens or starts the conversation, several start a group.

import { serverOrigin } from './invite';

export type Lookup = 'found' | 'missing' | 'unreachable';
type Person = { id: string; displayName: string };

const MAX_SUGGESTIONS = 6;

/** The address `name@server` in lower case, or `null` when the text is none. */
export function parseAddress(input: string): string | null {
	const m = /^@?([^\s@/\\:?#]+)@([^\s@/\\?#]+)$/.exec(input.trim());
	return m && serverOrigin(m[2]) ? `${m[1]}@${m[2]}`.toLowerCase() : null;
}

/** The people one knows who match what is typed, without oneself, the blocked and the chosen. */
export function suggestions<P extends Person>(people: P[], opts: { me: string; blocked: string[]; chosen: string[]; query: string }): P[] {
	const q = opts.query.trim().toLowerCase();
	return people
		.filter((p) => p.id.includes('@') && p.id !== opts.me && !opts.blocked.includes(p.id) && !opts.chosen.includes(p.id))
		.filter((p) => p.displayName.toLowerCase().includes(q) || p.id.toLowerCase().includes(q))
		.sort((a, b) => a.displayName.localeCompare(b.displayName))
		.slice(0, MAX_SUGGESTIONS);
}

/** A server answers for any name with a profile; only an account that exists has something in it. */
export function accountExists(p: { display_name?: string | null; created_at?: number | null; avatar?: string | null; bio?: string | null }): boolean {
	return !!p.display_name || p.created_at != null || !!p.avatar || !!p.bio;
}

export function lookupProblem(found: Lookup, address: string): string | null {
	if (found === 'found') return null;
	if (found === 'missing') return `There is no account ${address}.`;
	return `Could not reach ${address.slice(address.lastIndexOf('@') + 1)}. Check the address and try again.`;
}

/** Why the conversation could not be started, in words. */
export function startProblem(message: string): string {
	const silent = /(\S+@\S+) cannot receive DMs/.exec(message);
	if (silent) return `${silent[1]} cannot receive messages yet. They have to sign in to Harmony once.`;
	return `Could not start the conversation: ${message}`;
}
