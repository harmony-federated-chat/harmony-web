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
	/** Whether anyone may mention the role. */
	mentionable?: boolean;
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
	/** What the backend needs to download it (the key material), opaque to the UI. */
	ref?: unknown;
}

export interface Reaction {
	emoji: string;
	/** Who reacted, as far as known: the server tells the count first and who on request. */
	userIds: Id[];
	/** How many reacted, when more than `userIds` says (the real backend). */
	count?: number;
	/** The server's tag of the reaction, to ask who reacted. */
	tag?: string;
	/** Whether this account reacted, when `userIds` does not say. */
	me?: boolean;
}

/**
 * Delivery state of a message. Encryption is invisible: "sent" covers
 * everything that went well. "unverified" is only set when the content could
 * not be authenticated (something is genuinely wrong) and the UI then warns.
 * "problem" is a message this device cannot read (yet), or that was rejected:
 * `content` then says so and `problem` tells why (desktop `Delivery::Problem`).
 */
export type Delivery = 'pending' | 'sent' | 'failed' | 'unverified' | 'problem';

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
	/** Why the message cannot be shown, with `delivery: 'problem'`. */
	problem?: string;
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
	/** Older messages exist. */
	hasMore: boolean;
	/** Newer messages exist (a page around a message). */
	hasMoreAfter?: boolean;
}

/** A pinned message of a channel or DM. */
export interface Pin {
	message: Message;
	pinnedBy: Id;
	pinnedAt: number;
}

/** A picture: a person's avatar or a community's icon or banner. */
export type PictureRef = { user: Id } | { community: Id; kind: 'icon' | 'banner' };

/** A slash command of a bot (harmony-chat §2.20.3). */
export interface BotCommand {
	bot: Id;
	name: string;
	description: string;
	options: { name: string; description: string; type: string; required: boolean }[];
}

export interface NewMessage {
	content: string;
	replyTo?: Id;
	attachments?: Attachment[];
	/** Who the text mentions (`<@fid>`, `<@&role>`, `@everyone` in it). */
	mentions?: { users: Id[]; roles: Id[]; everyone: boolean };
	nonce: string;
}

/** Whether this device may read (harmony-chat §4.2.7). `waiting`: another device must approve it,
 * or the key backup must; `noRoot`: no approved device is left. */
export type Approval = 'approved' | 'waiting' | 'noRoot';

/** A sign-in of this account on another device: the new-sign-in notice, and the approval
 * prompt while it is not approved (desktop `SignInNotice`). */
export interface SignInNotice {
	session: Id;
	device: string;
	/** How it signed in: `new_device_link`, `admin_link`, `device_flow`, `bot` or a browser. */
	method: string;
	at: number;
	approved: boolean;
}

/** The account's key backup (harmony-chat §4.9). */
export interface BackupStatus {
	exists: boolean;
	hasPasskey: boolean;
	hasRecoveryCode: boolean;
	/** This device holds the backup's key: it can add to the backup. Without it, it restores first. */
	holdsKey: boolean;
	/** How many key records the backup holds. */
	records: number;
}

/** One way to open the key backup: a passkey or a recovery code. */
export interface BackupWrapper {
	id: Id;
	kind: 'passkey' | 'recoveryCode';
	/** The site the passkey belongs to. */
	rpId?: string;
	createdAt: number;
}

/** A message request (harmony-chat §3.3.1): a DM from someone new, joined once accepted. */
export interface DmRequest {
	id: Id;
	/** The sender's FID. */
	from: Id;
	conversationId: Id;
	name: string;
	/** The first message, as the sender wrote it (not verified). */
	text?: string;
	ignored: boolean;
	createdAt: number;
}

export type BackendEvent =
	| { type: 'message.created'; message: Message }
	| { type: 'message.updated'; message: Message }
	| { type: 'message.deleted'; conversationId: Id; messageId: Id }
	| { type: 'typing'; conversationId: Id; userId: Id }
	| { type: 'presence'; userId: Id; presence: Presence }
	| { type: 'channel.created'; channel: Channel }
	| { type: 'conversation.created'; conversation: DirectConversation }
	| { type: 'message.edited'; conversationId: Id; messageId: Id; content: string }
	| { type: 'community.created'; community: Community; categories: Category[]; channels: Channel[] }
	| { type: 'community.removed'; communityId: Id }
	| { type: 'channel.deleted'; communityId: Id; channelId: Id }
	| { type: 'dm.request'; request: DmRequest }
	| { type: 'approval.changed'; approval: Approval }
	| { type: 'approval.code'; code: string }
	| { type: 'signin.new'; notice: SignInNotice }
	| { type: 'signin.approved'; session: Id }
	| { type: 'reaction.changed'; conversationId: Id; messageId: Id; tag: string; emoji?: string; userId: Id; added: boolean; count: number }
	| { type: 'pins.changed'; conversationId: Id }
	| { type: 'read.updated'; conversationId: Id; lastReadId: Id | null; mentions: number }
	| { type: 'connection'; connected: boolean };
