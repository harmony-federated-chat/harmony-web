// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type {
	Attachment,
	AuthStatus,
	BackendEvent,
	Category,
	Channel,
	Community,
	DirectConversation,
	Id,
	InvitePreview,
	Member,
	Message,
	MessagePage,
	NewMessage,
	Presence,
	ReadState,
	Role,
	Session,
	User
} from './types';

export type Unsubscribe = () => void;

/**
 * Everything the UI needs from a server. The real implementation talks
 * polyproto and the Harmony chat extension; `MockBackend` is an in-memory
 * stand-in. The UI never touches encryption, so none of it appears here.
 */
export interface Backend {
	// Auth
	getAuthStatus(): Promise<AuthStatus>;
	/** Starts the OIDC login; the browser leaves the page. */
	startLogin(returnTo?: string): Promise<void>;
	logout(): Promise<void>;

	// Communities
	listCommunities(): Promise<Community[]>;
	createCommunity(name: string): Promise<Community>;
	listChannels(communityId: Id): Promise<{ categories: Category[]; channels: Channel[] }>;
	createChannel(communityId: Id, name: string, categoryId: Id | null): Promise<Channel>;
	listMembers(communityId: Id): Promise<{ roles: Role[]; members: Member[]; users: User[] }>;
	createInvite(communityId: Id): Promise<string>;
	getInvite(code: string): Promise<InvitePreview | null>;
	acceptInvite(code: string): Promise<Community>;

	// Direct conversations
	listDirectConversations(): Promise<{ conversations: DirectConversation[]; users: User[] }>;
	openDirectConversation(userIds: Id[]): Promise<DirectConversation>;

	// Messages
	getMessages(conversationId: Id, opts: { before?: Id; limit: number }): Promise<MessagePage>;
	sendMessage(conversationId: Id, message: NewMessage): Promise<Message>;
	editMessage(conversationId: Id, messageId: Id, content: string): Promise<Message>;
	deleteMessage(conversationId: Id, messageId: Id): Promise<void>;
	toggleReaction(conversationId: Id, messageId: Id, emoji: string): Promise<Message>;
	uploadAttachment(file: File): Promise<Attachment>;

	// Ephemeral state
	sendTyping(conversationId: Id): Promise<void>;
	setPresence(presence: Presence): Promise<void>;
	getReadStates(): Promise<ReadState[]>;
	markRead(conversationId: Id, messageId: Id): Promise<void>;

	// Sessions
	listSessions(): Promise<Session[]>;
	revokeSession(sessionId: Id): Promise<void>;

	// Live updates
	subscribe(listener: (event: BackendEvent) => void): Unsubscribe;
}
