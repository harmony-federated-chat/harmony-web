// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

export type Id = string;

export type Presence = 'online' | 'idle' | 'dnd' | 'offline';

export interface User {
	id: Id;
	/** Federated handle, e.g. "alice@example.org". */
	handle: string;
	displayName: string;
	presence: Presence;
	statusText?: string;
}

export interface Role {
	id: Id;
	name: string;
	/** CSS colour, shown on the member's name. */
	color?: string;
	/** Lower is higher in the member list. */
	position: number;
	/** Whether members with this role are listed separately. */
	hoist: boolean;
}

export interface Member {
	userId: Id;
	roleIds: Id[];
}

export interface Community {
	id: Id;
	name: string;
	ownerId: Id;
}

export interface Category {
	id: Id;
	communityId: Id;
	name: string;
	position: number;
}

export interface Channel {
	id: Id;
	communityId: Id;
	categoryId: Id | null;
	name: string;
	topic?: string;
	position: number;
}

export interface DirectConversation {
	id: Id;
	kind: 'dm' | 'group';
	/** Group name; DMs are named after the other participant. */
	name?: string;
	memberIds: Id[];
	lastMessageAt: number;
}

export interface Attachment {
	id: Id;
	name: string;
	size: number;
	mime: string;
	url?: string;
}

export interface Reaction {
	emoji: string;
	userIds: Id[];
}

/**
 * Delivery state of a message. Encryption is invisible: "sent" covers
 * everything that went well. "unverified" is only set when the content could
 * not be authenticated (something is genuinely wrong) and the UI then warns.
 */
export type Delivery = 'pending' | 'sent' | 'failed' | 'unverified';

export interface Message {
	id: Id;
	/** Channel id or direct conversation id. */
	conversationId: Id;
	authorId: Id;
	content: string;
	createdAt: number;
	editedAt?: number;
	replyTo?: Id;
	reactions: Reaction[];
	attachments: Attachment[];
	delivery: Delivery;
	/** Client-chosen id that ties an optimistic message to its confirmation. */
	nonce?: string;
}

export interface ReadState {
	conversationId: Id;
	lastReadId: Id | null;
	unread: number;
	mentions: number;
}

export interface Session {
	id: Id;
	device: string;
	location: string;
	createdAt: number;
	lastSeenAt: number;
	current: boolean;
}

export interface InvitePreview {
	code: string;
	communityName: string;
	memberCount: number;
	inviterName: string;
}

export interface AuthStatus {
	authenticated: boolean;
	user?: User;
}

export interface MessagePage {
	messages: Message[];
	hasMore: boolean;
}

export interface NewMessage {
	content: string;
	replyTo?: Id;
	attachments?: Attachment[];
	nonce: string;
}

export type BackendEvent =
	| { type: 'message.created'; message: Message }
	| { type: 'message.updated'; message: Message }
	| { type: 'message.deleted'; conversationId: Id; messageId: Id }
	| { type: 'typing'; conversationId: Id; userId: Id }
	| { type: 'presence'; userId: Id; presence: Presence }
	| { type: 'channel.created'; channel: Channel }
	| { type: 'conversation.created'; conversation: DirectConversation };
