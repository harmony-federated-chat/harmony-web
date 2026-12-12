// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type {
	Approval,
	Attachment,
	AuthStatus,
	BackupStatus,
	BackupWrapper,
	BackendEvent,
	Category,
	Channel,
	Community,
	DirectConversation,
	DmRequest,
	Id,
	InvitePreview,
	Member,
	Message,
	MessagePage,
	PictureRef,
	Pin,
	NewMessage,
	BotCommand,
	Presence,
	ReadState,
	Role,
	Session,
	SignInNotice,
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
	/**
	 * Finishes the sign-in from the URL the browser came back to (`/auth/callback`) and
	 * enrols this device. Returns the path the user started from, if any.
	 */
	completeLogin(callbackUrl: string): Promise<string | undefined>;
	logout(): Promise<void>;

	// Device approval (harmony-chat §4.2.7)
	approvalStatus(): Promise<Approval>;
	/** Other sign-ins of this account that wait for approval, newest first. */
	waitingSignIns(): Promise<SignInNotice[]>;
	/** Starts comparing codes with a waiting sign-in; the code both devices show. */
	startVerification(session: Id): Promise<string>;
	/** Approves a sign-in after its codes matched. A sensitive action: the backend has the
	 * user confirm at the identity provider. */
	approveDevice(session: Id): Promise<void>;
	/** "This wasn't me": signs the waiting session out. */
	rejectSignIn(session: Id): Promise<void>;
	/** Whether the account has a key backup this waiting device can be approved with. */
	backupStatus(): Promise<BackupStatus>;
	/** Approves this waiting device with a passkey of the key backup and restores it. */
	approveWithPasskey(): Promise<void>;
	/** The same with the recovery code. */
	approveWithRecoveryCode(code: string): Promise<void>;
	/** Makes this device the account's new first device (a sensitive action). */
	startFresh(): Promise<void>;

	// Key backup (harmony-chat §4.9; desktop Settings, Security)
	/** The ways to open the key backup. */
	backupWrappers(): Promise<BackupWrapper[]>;
	/** Registers a passkey and adds it to the key backup (making the backup on the first
	 * device), then backs up this device's keys. */
	addBackupPasskey(): Promise<BackupWrapper>;
	/** Makes a recovery code (shown once, not kept), then backs up this device's keys. */
	createRecoveryCode(): Promise<string>;
	/** That passkey or recovery code no longer opens the backup. */
	removeBackupWrapper(id: Id): Promise<void>;
	/** Deletes the key backup (a sensitive action: may ask to confirm at the identity provider). */
	deleteBackup(): Promise<void>;
	/** Uploads the keys the backup does not have yet; returns how many. */
	backUpKeys(): Promise<number>;
	/** On an approved device without the backup's key: restores the backup's keys. */
	restoreWithPasskey(): Promise<number>;
	restoreWithRecoveryCode(code: string): Promise<number>;

	// Communities
	listCommunities(): Promise<Community[]>;
	createCommunity(name: string): Promise<Community>;
	listChannels(communityId: Id): Promise<{ categories: Category[]; channels: Channel[] }>;
	createChannel(communityId: Id, name: string, categoryId: Id | null): Promise<Channel>;
	/** `mentionEveryone`: whether this account may mention `@everyone` and every role there. */
	listMembers(communityId: Id): Promise<{ roles: Role[]; members: Member[]; users: User[]; mentionEveryone?: boolean }>;
	/** The slash commands of the bots in a community. */
	listCommands(communityId: Id): Promise<BotCommand[]>;
	/** Looks at a community (or none): the server then sends who of its members is online. */
	focus(communityId: Id | null): Promise<void>;
	createInvite(communityId: Id): Promise<string>;
	getInvite(code: string): Promise<InvitePreview | null>;
	acceptInvite(code: string): Promise<Community>;

	// Direct conversations
	listDirectConversations(): Promise<{ conversations: DirectConversation[]; users: User[] }>;
	openDirectConversation(userIds: Id[]): Promise<DirectConversation>;
	/** The message requests (harmony-chat §3.3.1). */
	listDmRequests(): Promise<DmRequest[]>;
	/** Accepts a request: the conversation opens. */
	acceptDmRequest(id: Id): Promise<DirectConversation>;

	// Messages
	/** A page of history: older than `before`, or around `around` (the message in the middle). */
	getMessages(conversationId: Id, opts: { before?: Id; around?: Id; limit: number }): Promise<MessagePage>;
	sendMessage(conversationId: Id, message: NewMessage): Promise<Message>;
	editMessage(conversationId: Id, messageId: Id, content: string): Promise<void>;
	deleteMessage(conversationId: Id, messageId: Id): Promise<void>;
	/** Adds this account's reaction, or takes it back. */
	setReaction(conversationId: Id, messageId: Id, emoji: string, on: boolean): Promise<void>;
	/** Who reacted with `emoji` (desktop `reaction_users`). */
	reactionUsers(conversationId: Id, messageId: Id, emoji: string): Promise<Id[]>;
	/** Uploads a file for a message of the conversation; send the result with the message. */
	uploadAttachment(conversationId: Id, file: File): Promise<Attachment>;
	/** The decrypted file. */
	downloadAttachment(attachment: Attachment): Promise<Blob>;
	/** The pinned messages of a channel or DM, newest pin first. */
	listPins(conversationId: Id): Promise<Pin[]>;
	setPinned(conversationId: Id, messageId: Id, pinned: boolean): Promise<void>;
	/** An avatar, icon or banner; `null` when there is none. */
	loadPicture(ref: PictureRef): Promise<Blob | null>;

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
