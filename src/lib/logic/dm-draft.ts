// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A DM with someone new is a draft: nothing is created on the server until the first message,
// which starts it as a message request (desktop `open_dm`, `send_first_message`).
import type { DirectConversation, Id } from '../backend/types';

export const DRAFT_PREFIX = 'draft:';

export const isDraft = (id: Id): boolean => id.startsWith(DRAFT_PREFIX);

/** The person a draft is with, null for another conversation. */
export const draftPeer = (id: Id): Id | null => (isDraft(id) ? id.slice(DRAFT_PREFIX.length) : null);

const listed = (names: string[]) => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** What is said of those of a new group whose request did not get out. */
export function notAskedLine(names: string[]): string | null {
	if (!names.length) return null;
	return `${listed(names)} ${names.length === 1 ? 'has' : 'have'} not been asked yet`;
}

/** What the sender of a message request is told while these have not accepted (UX 2a, U14). */
export function requestNote(names: string[]): string | null {
	if (!names.length) return null;
	return `${listed(names)} ${names.length === 1 ? 'sees' : 'see'} this as a request until they accept`;
}

export function draftOf(me: Id, peer: Id, now: number): DirectConversation {
	return { id: DRAFT_PREFIX + peer, kind: 'dm', memberIds: [me, peer], lastMessageAt: now, draft: true };
}
