// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// "Write to somebody" (UX 2a): an address `name@server`, with the people one knows as suggestions.
// One person opens or starts the conversation, several start a group.

import { serverOrigin } from './invite';

export type Lookup = 'found' | 'missing' | 'unreachable';
type Person = { id: string; displayName: string };

const MAX_SUGGESTIONS = 6;
/** A group holds 10 people, oneself included. */
export const MAX_OTHERS = 9;
export const GROUP_FULL = 'A group can have at most 10 people.';

/** The address `name@server` in lower case, or `null` when the text is none. */
export function parseAddress(input: string): string | null {
	const m = /^@?([^\s@/\\:?#]+)@([^\s@/\\?#]+)$/.exec(input.trim());
	const origin = m && serverOrigin(m[2]);
	// The server as the browser reads it, so that one person is not written two ways.
	return m && origin ? `${m[1].toLowerCase()}@${new URL(origin).host}` : null;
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

export function lookupProblem(found: Lookup, address: string): string | null {
	if (found === 'found') return null;
	if (found === 'missing') return `There is no account ${address}.`;
	return `Could not reach ${serverOf(address)}. Check the address and try again.`;
}

export const serverOf = (address: string) => address.slice(address.lastIndexOf('@') + 1);

/** Why these cannot be written to, as far as this app knows itself, or `null`. */
export function targetProblem(ids: string[], opts: { me: string; blocked: string[]; nameOf: (id: string) => string }): string | null {
	if (ids.length > MAX_OTHERS) return GROUP_FULL;
	if (ids.includes(opts.me)) return 'That is your own address.';
	const blocked = ids.find((id) => opts.blocked.includes(id));
	return blocked ? `You have blocked ${opts.nameOf(blocked)}. Unblock them first.` : null;
}

/** `promise`, or `late` when it has not answered in `ms`. */
export function within<T>(promise: Promise<T>, ms: number, late: T): Promise<T> {
	let timer: ReturnType<typeof setTimeout>;
	return Promise.race([promise, new Promise<T>((done) => (timer = setTimeout(done, ms, late)))]).finally(() => clearTimeout(timer));
}

export const notAskedNote = (names: string[]) => `Could not send a message request to ${names.join(', ')}.`;

/** Why the conversation could not be started, in words. */
export function startProblem(err: unknown): string {
	const e = err as { name?: string; fid?: string; unreachable?: boolean };
	if (e?.name === 'PeerUnavailable' && e.fid) {
		if (e.unreachable) return lookupProblem('unreachable', e.fid)!;
		return `${e.fid} cannot receive messages yet. They have to sign in to Harmony once.`;
	}
	return `Could not start the conversation: ${err instanceof Error ? err.message : String(err)}`;
}
