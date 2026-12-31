// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Message, ReadState } from '../backend/types';
import { tokenizeMentions } from './mentions';

export type ReadStates = Record<Id, ReadState>;

export interface IncomingContext {
	activeId: Id | null;
	selfId: Id;
	/** The roles the user has in the community of the message. */
	selfRoles?: Id[];
}

/** Whether `content` mentions `me`: by `<@fid>`, by `@everyone`, or by a role in `roles`. */
export function mentionsUser(content: string, me: Id, roles: Id[]): boolean {
	return tokenizeMentions(content).some((t) => t.kind === 'everyone' || (t.kind === 'user' && t.id === me) || (t.kind === 'role' && roles.includes(t.id)));
}

/** Whether the counts of `state` came from the server with message `id` in them already. */
export const countedIn = (state: ReadState | undefined, id: Id): boolean => !!state?.newestId && id <= state.newestId;

export function applyIncoming(states: ReadStates, message: Message, ctx: IncomingContext): ReadStates {
	if (message.authorId === ctx.selfId || message.conversationId === ctx.activeId) return states;
	if (countedIn(states[message.conversationId], message.id)) return states;
	const prev = states[message.conversationId] ?? {
		conversationId: message.conversationId,
		lastReadId: null,
		unread: 0,
		mentions: 0
	};
	const mention = mentionsUser(message.content, ctx.selfId, ctx.selfRoles ?? []);
	return {
		...states,
		[message.conversationId]: {
			...prev,
			unread: prev.unread + 1,
			mentions: prev.mentions + (mention ? 1 : 0)
		}
	};
}

export function markReadState(states: ReadStates, conversationId: Id, messageId: Id): ReadStates {
	return { ...states, [conversationId]: { conversationId, lastReadId: messageId, unread: 0, mentions: 0 } };
}

export function sumUnread(states: ReadStates, ids: Id[]): { unread: number; mentions: number } {
	let unread = 0;
	let mentions = 0;
	for (const id of ids) {
		const s = states[id];
		if (s) {
			unread += s.unread;
			mentions += s.mentions;
		}
	}
	return { unread, mentions };
}
