// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Message } from '../backend/types';

export function compareMessages(a: Message, b: Message): number {
	return a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** A new message's name: 16 random bytes in base64url, its `client_ref` on the wire. */
export function messageName(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return btoa(String.fromCharCode(...bytes))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');
}

export function createPending(p: {
	nonce: string;
	conversationId: Id;
	authorId: Id;
	content: string;
	now: number;
	replyTo?: Id;
	attachments?: Message['attachments'];
	sticker?: Id;
}): Message {
	return {
		id: 'pending:' + p.nonce,
		nonce: p.nonce,
		conversationId: p.conversationId,
		authorId: p.authorId,
		content: p.content,
		createdAt: p.now,
		replyTo: p.replyTo,
		reactions: [],
		attachments: p.attachments ?? [],
		delivery: 'pending',
		...(p.sticker ? { sticker: p.sticker } : {})
	};
}

/** Inserts or replaces a message (from an event), keeping time order. */
export function insertMessage(list: Message[], message: Message): Message[] {
	const rest = list.filter(
		(m) => m.id !== message.id && !(message.nonce && m.nonce === message.nonce && m.delivery !== 'sent')
	);
	rest.push(message);
	return rest.sort(compareMessages);
}

/** Swaps the optimistic message with the server's confirmation. */
export function reconcile(list: Message[], nonce: string, confirmed: Message): Message[] {
	const rest = list.filter((m) => m.nonce !== nonce && m.id !== confirmed.id);
	rest.push({ ...confirmed, nonce, delivery: confirmed.delivery === 'pending' ? 'sent' : confirmed.delivery });
	return rest.sort(compareMessages);
}

function setDelivery(list: Message[], nonce: string, delivery: Message['delivery']): Message[] {
	return list.map((m) => (m.nonce === nonce && m.id.startsWith('pending:') ? { ...m, delivery } : m));
}

export const markFailed = (list: Message[], nonce: string) => setDelivery(list, nonce, 'failed');
export const retryPending = (list: Message[], nonce: string) => setDelivery(list, nonce, 'pending');

/** The list without the messages still on their way, or not sent, that `page` shows as arrived. */
export function withoutArrived(list: Message[], page: Message[]): Message[] {
	const nonces = new Set(page.flatMap((m) => (m.nonce ? [m.nonce] : [])));
	return list.filter((m) => !(m.id.startsWith('pending:') && m.nonce && nonces.has(m.nonce)));
}
