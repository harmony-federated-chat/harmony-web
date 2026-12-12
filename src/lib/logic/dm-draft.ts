// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A DM with someone new is a draft: nothing is created on the server until the first message,
// which starts it as a message request (desktop `open_dm`, `send_first_message`).
import type { DirectConversation, Id } from '../backend/types';

export const DRAFT_PREFIX = 'draft:';

export const isDraft = (id: Id): boolean => id.startsWith(DRAFT_PREFIX);

/** The person a draft is with, null for another conversation. */
export const draftPeer = (id: Id): Id | null => (isDraft(id) ? id.slice(DRAFT_PREFIX.length) : null);

export function draftOf(me: Id, peer: Id, now: number): DirectConversation {
	return { id: DRAFT_PREFIX + peer, kind: 'dm', memberIds: [me, peer], lastMessageAt: now, draft: true };
}
