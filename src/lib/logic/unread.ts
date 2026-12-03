// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Message, ReadState } from '../backend/types';

export type ReadStates = Record<Id, ReadState>;

export interface IncomingContext {
	activeId: Id | null;
	selfId: Id;
	/** Names that count as a mention of the user ("@name"). */
	selfNames?: string[];
}

export function mentionsUser(content: string, names: string[]): boolean {
	const lower = content.toLowerCase();
	return names.some((n) => lower.includes('@' + n.toLowerCase()));
}

export function applyIncoming(states: ReadStates, message: Message, ctx: IncomingContext): ReadStates {
	if (message.authorId === ctx.selfId || message.conversationId === ctx.activeId) return states;
	const prev = states[message.conversationId] ?? {
		conversationId: message.conversationId,
		lastReadId: null,
		unread: 0,
		mentions: 0
	};
	const mention = ctx.selfNames ? mentionsUser(message.content, ctx.selfNames) : false;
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
