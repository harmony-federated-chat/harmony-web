// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

export type Id = string;

import type { UserStatus } from '../logic/status';

export type Presence = 'online' | 'idle' | 'dnd' | 'offline';

export interface User {
	id: Id;
	/** Federated handle, e.g. "alice@example.org". */
	handle: string;
	displayName: string;
	presence: Presence;
	statusText?: string;
	/** Custom status and activity (spec §2.19). */
	status?: UserStatus;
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
	/** Their name in this community only. */
	nick?: string;
	/** The persona this member presents here, verified (instead of their account's name and picture). */
	persona?: PersonaMark;
}

/** Another server as the administration lists it (times in milliseconds). */
export interface ServerInfo {
	domain: string;
	/** Its people this server holds anything of, and those of them in a community here. */
	people: number;
	members: number;
	reports: number;
	lastSeen?: number;
	/** `config`: by the server's configuration, which only that changes. */
	blocked: 'no' | 'config' | 'admin';
	subdomains?: boolean;
	/** The domain an administrator's block is on: this one or one above it, the one to unblock. */
	coveredBy?: string;
	note?: string;
	by?: string;
	at?: number;
}

/** A report in the administration's inbox (times in milliseconds). A request has no `reason`, a
 * report of a server no `author`. `status` is the administrator's own. */
export interface OperatorReport {
	id: string;
	kind: 'message' | 'request' | 'server';
	reason?: string;
	created: number;
	reporter: string;
	author?: string;
	/** The server of the author, or the reported one. */
	domain?: string;
	/** `deleted`: it is gone, `name` is what it was called. */
	community?: { id: Id; name: string; deleted?: boolean };
	status: 'open' | 'resolved' | 'dismissed';
}

export interface OperatorReportDetail extends OperatorReport {
	/** The reporter's. */
	comment?: string;
	/** The administrator's, with who set the status and when. */
	note?: string;
	by?: string;
	at?: number;
	/** The reported messages, as their author signed them. */
	messages: { author?: string; at?: number; text: string; attachments: number }[];
	/** A message request: only its recipient can read it. */
	sealed: boolean;
}

export interface OperatorReportList {
	reports: OperatorReport[];
	total: number;
	/** All open reports, whichever are asked for. */
	open: number;
	page: number;
	pages: number;
}

/** A community as the administration lists it. */
export interface AdminCommunity {
	id: Id;
	name: string;
	owner: string;
	members: number;
	reports: number;
	created: number;
	closed?: { by: string; at: number; note?: string };
}

export interface AdminCommunityList {
	communities: AdminCommunity[];
	total: number;
	page: number;
	pages: number;
}

export interface ServerList {
	servers: ServerInfo[];
	total: number;
	page: number;
	pages: number;
}

/** Which servers' people may take part in a community (spec §10.1). */
export interface FederationPolicy {
	mode: 'open' | 'blocklist' | 'allowlist';
	domains: string[];
}

export interface Community {
	id: Id;
	name: string;
	ownerId: Id;
	description?: string;
	/** The server that keeps it (may be the home server). */
	host?: string;
}

/** Another server that does not answer, and the communities the account has there. */
export interface UnavailableHost {
	host: string;
	communityIds: Id[];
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
	/** `text` when not given. */
	kind?: 'text' | 'announcement' | 'forum' | 'voice';
	/** Seconds between a member's messages (0 or absent: off). */
	slowmode?: number;
	/** `@everyone` cannot see the channel. */
	private?: boolean;
}

export interface DirectConversation {
	id: Id;
	kind: 'dm' | 'group';
	/** Group name; DMs are named after the other participant. */
	name?: string;
	memberIds: Id[];
	lastMessageAt: number;
	/** The server that keeps the conversation, once it was listed. */
	host?: string;
	/** Who has not accepted the conversation yet (it is a message request for them). */
	pending?: Id[];
	/** Not created yet: its first message starts it as a message request. */
	draft?: boolean;
	/** Still a message request for the signed-in user (writing to somebody who asked first). */
	request?: boolean;
	/** Who of a new group could not be sent the request. */
	notAsked?: Id[];
	/** The personas the participants present here, verified, by FID. */
	personas?: Record<Id, PersonaMark>;
	/** The persona (its ID) the signed-in user presents here. */
	myPersona?: string;
}

export interface Attachment {
	id: Id;
	name: string;
	size: number;
	mime: string;
	url?: string;
	/** A picture's size in pixels, when the message says it. */
	width?: number;
	height?: number;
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
	/** Of an emoji from outside the community: uploads of its picture, for drawing it. */
	pictures?: EmojiPicture[];
}

/**
 * Delivery state of a message. Encryption is invisible: "sent" covers
 * everything that went well. "unverified" is only set when the content could
 * not be authenticated (something is genuinely wrong) and the UI then warns.
 * "problem" is a message this device cannot read (yet), or that was rejected:
 * `content` then says so and `problem` tells why (desktop `Delivery::Problem`).
 */
export type Delivery = 'pending' | 'sent' | 'failed' | 'unverified' | 'problem';

/** What is said about the device of a message (harmony-chat §4.8.3). */
export type DeviceMark = 'unapproved' | 'unchecked';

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
	/** Set when the author never approved the device that sent it (`unapproved`), or when their
	 * server has not said so for a minute (`unchecked`). The message is shown with a mark. */
	device?: DeviceMark;
	/** Why the message cannot be shown, with `delivery: 'problem'`. */
	problem?: string;
	/** With `delivery: 'problem'`: the keys may still come. Not set for a rejected message. */
	waiting?: boolean;
	/** The id of the sticker of the community this message is. */
	sticker?: Id;
	/** The pictures of the emoji from outside the community, by emoji id. */
	emojiPictures?: Record<Id, EmojiPicture>;
	/** Only on what was just sent: the emoji that went without their picture (readers see `:name:`). */
	droppedPictures?: Id[];
	/** Set when a webhook posted it: the name it posts under. Such a message is not encrypted. */
	webhook?: string;
	/** With `inThread`: the channel of the thread. */
	channelId?: Id;
	/** A message of a thread: its `conversationId` is the thread's id. */
	inThread?: boolean;
}

/** A thread or forum post (harmony-chat §2.18.1). Its messages are those of the conversation
 * with the thread's id (`getMessages`, `sendMessage`, ... take it like a channel's). */
export interface ThreadInfo {
	id: Id;
	channelId: Id;
	name: string;
	ownerId: Id;
	/** The channel message it started from (none for forum posts). */
	origin?: Id;
	/** Archived by a member; see `isArchived` for the derived state. */
	archived: boolean;
	locked: boolean;
	autoArchiveMinutes: number;
	lastActivity: number;
	lastMessage?: Id;
	messageCount: number;
	createdAt: number;
	/** The signed-in member's read position, and the mentions after it. */
	lastRead?: Id;
	mentionCount: number;
}

/** What to change of a thread; a field left out stays. */
export interface ThreadEdit {
	name?: string;
	archived?: boolean;
	locked?: boolean;
}

export interface ReadState {
	conversationId: Id;
	lastReadId: Id | null;
	unread: number;
	mentions: number;
	/** The newest message there was when this was asked for. */
	newestId?: Id;
}

export interface Session {
	id: Id;
	/** What the signing out of a device goes by; a session that never activated has none. */
	sessionId?: Id;
	device: string;
	location: string;
	createdAt: number;
	lastSeenAt: number;
	current: boolean;
}

/** Where the account is offered for a service (core §7.2). */
export interface ServiceInfo {
	service: string;
	url: string;
	primary: boolean;
}

/** Settings, Security: the key backup and the account's services (desktop `security_info`). */
export interface SecurityInfo {
	backupExists: boolean;
	recoveryCode: boolean;
	services: ServiceInfo[];
}

export interface PasskeyInfo {
	id: Id;
	name: string;
	/** When it was added, as the server writes it. */
	created: string;
}

/** The signed-in user's account at the identity provider. */
export interface AccountInfo {
	username: string;
	name: string;
	email: string;
	isAdmin: boolean;
	passkeys: PasskeyInfo[];
}

/** A one-time login link (and the code inside it). */
export interface AccessLink {
	url: string;
	code: string;
	/** ms */
	expiresAt: number;
}

/** What approving the code another device shows would do. */
export interface SignInRequest {
	device: string;
	expiresIn: number;
}

/** The codes a device that is not signed in shows, for a signed-in device to approve. */
export interface SignInCode {
	code: string;
	/** The page with the code filled in (shown as a QR code). */
	url: string;
	expiresIn: number;
}

/** A QR code: `modules[y * size + x]` is true for a dark module. */
export interface QrModules {
	size: number;
	modules: boolean[];
}

/** Where a profile page is opened from: which community's roles and join date it shows. */
export interface ProfileScope {
	communityId?: Id;
}

/** Everything a profile page shows (harmony-chat §2.11.2). */
export interface ProfileView {
	user: User;
	/** The root identity's address. */
	root: string;
	server: string;
	hasBanner: boolean;
	hasAvatar: boolean;
	bio?: string;
	/** The communities of the signed-in user that this person is in too. */
	mutual: Community[];
	/** Their roles in the community the page was opened from. */
	roles: Role[];
	joined?: number;
	created?: number;
	/** Said when the person's own server could not be asked, or what it sent not be checked. */
	note?: string;
	/** The own page: its values, to say which of them were seen (no name: a nick stands there). */
	mine?: Partial<ProfileFields>;
}

/** The values of the own profile; `''` is none (no name chosen: the account's shows). `avatar` and
 * `banner` are image ids. */
export interface ProfileFields {
	name: string;
	bio: string;
	avatar: string;
	banner: string;
}

/** The own profile (harmony-chat §2.11.7). */
export interface OwnProfile {
	/** The name others see. */
	displayName: string;
	fields: ProfileFields;
	/** Values a device put there that is signed out or cannot be checked: to ask the user about. */
	toConfirm: Partial<ProfileFields> | null;
	/** What is not in `fields` cannot be seen, which does not mean that it is empty. */
	invalid: boolean;
	/** It could not be checked just now. */
	unsure: boolean;
}

export interface InvitePreview {
	code: string;
	/** A personal invite (`dm`) opens a chat with the inviter; the default is a community. */
	kind?: 'community' | 'dm';
	communityName: string;
	/** To tell whether the person is a member already. */
	communityId?: Id;
	description?: string;
	memberCount: number;
	inviterName: string;
	/** The server the invite is on, when it is not the person's own. */
	host?: string;
	/** The server makes accounts from this invite. */
	signup?: boolean;
	/** The image id of the community's picture. */
	icon?: string;
}

export interface AuthStatus {
	authenticated: boolean;
	user?: User;
	/** The saved session is over, or its certificate has run out: the user has to sign in again. */
	ended?: string;
	/** With `ended`: another device signed this one out. */
	signedOut?: SignedOutBy;
}

/** What became of the key of a device that was signed out: `revoked` and `no_key` are done; the
 * others still count: `pending` (tried again at every connection), `unsupported` (the server is
 * too old) and `not_approved` (this device may not take keys away). */
export type KeyRemoval = 'revoked' | 'no_key' | 'pending' | 'unsupported' | 'not_approved';

/** The backup key after a loss: `needs_new_way` (a new key; the user needs a new recovery code or
 * passkey), `known` (the lost device still knows it) and `unchecked` (it could not be told). */
export type LostBackup = 'none' | 'known' | 'replaced' | 'needs_new_way' | 'unchecked';

export interface LostReport {
	key: KeyRemoval;
	/** All sessions that were signed out. */
	sessions: Id[];
	backup: LostBackup;
}

/** A device that was approved through a lost one. */
export interface ApprovedDevice {
	sessionId: Id;
	approvedAt: number;
	byBackup: boolean;
	current: boolean;
}

/** Who signed out this device; `name` is null if this device never saw it in the list. */
export interface SignedOutBy {
	name: string | null;
	at: number;
	reason: 'signed_out' | 'lost';
}

/** A key backup whose key was replaced after a loss. */
export interface OldBackup {
	id: Id;
	frozenAt: number;
	records: number;
	hasRecoveryCode: boolean;
	hasPasskey: boolean;
	/** All of it is in the new backup. */
	finished: boolean;
	/** When it is removed for good, once `finished`. */
	goesAt: number | null;
	/** How much of it this device has; null without its key. */
	read: 'unread' | 'read' | 'partly' | null;
}

export interface MessagePage {
	messages: Message[];
	/** Older messages exist. */
	hasMore: boolean;
	/** Newer messages exist (a page around a message). */
	hasMoreAfter?: boolean;
}

/** Who came to a group DM and who left it, when this device noticed. */
export interface ParticipantChange {
	at: number;
	added: Id[];
	removed: Id[];
}

/** A pinned message of a channel or DM. */
export interface Pin {
	message: Message;
	pinnedBy: Id;
	pinnedAt: number;
}

/** A picture: a person's avatar or a community's icon or banner. */
export type PictureRef =
	| { user: Id; kind?: 'avatar' | 'banner'; image?: string }
	| { community: Id; kind: 'icon' | 'banner' }
	/** The picture of a custom emoji or sticker of a community. */
	| { community: Id; expression: Id }
	/** An emoji of a message or reaction in `conversation`, drawn from what came with it. */
	| { conversation: Id; emoji: Id; pictures?: EmojiPicture[] }
	/** The picture of a community somebody is invited to, on the server `host` or the own one. */
	| { inviteIcon: string; host?: string };

/** A custom emoji of a community (harmony-chat §2.16.1). It goes into text as `<:name:id>`. */
export interface CustomEmoji {
	id: Id;
	name: string;
	animated: boolean;
}

/** A sticker of a community (§2.16.2). */
export interface Sticker {
	id: Id;
	name: string;
	description: string;
	animated: boolean;
}

/** The picture of an emoji that came with a message or reaction, opaque to the UI (it holds the
 * key of the upload). The same picture always has the same `digest`. */
export interface EmojiPicture {
	id: Id;
	size: number;
	animated: boolean;
	digest: string;
	[key: string]: unknown;
}

/** The emoji of one community that can be chosen in a conversation. `own`: the conversation is in
 * it. `sendable`: they can be used there now (those of others are sent as pictures). */
export interface EmojiGroup {
	communityId: Id;
	name: string;
	own: boolean;
	sendable: boolean;
	emoji: CustomEmoji[];
}

/** The emoji and stickers of a community. */
export interface Expressions {
	emoji: CustomEmoji[];
	stickers: Sticker[];
}

/** A node of a parsed message (`parseMarkdown`, spec §2.9.6); see `logic/markdown.ts`. */
export type MdInline =
	| { t: 'text' | 'code'; v: string }
	| { t: 'br' | 'everyone' }
	| { t: 'em' | 'strong' | 'underline' | 'strike' | 'spoiler'; c: MdInline[] }
	| { t: 'link'; c: MdInline[]; url: string }
	| { t: 'mention'; fid: string }
	| { t: 'role' | 'channel'; id: string }
	| { t: 'emoji'; name: string; id: string };

export type MdBlock =
	| { t: 'paragraph'; c: MdInline[] }
	| { t: 'heading'; level: number; c: MdInline[] }
	| { t: 'quote'; c: MdBlock[] }
	| { t: 'code_block'; lang: string | null; text: string }
	| { t: 'list'; ordered: boolean; start: number; items: { c: MdInline[]; sub: MdBlock[] }[] };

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
	/** A sticker of the community to send as the message (the text is empty). */
	sticker?: Id;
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
	/** The key was replaced after a loss: a new recovery code or passkey is needed. */
	needsNewWay: boolean;
	/** The new key has not arrived here from the other devices. */
	waitsForKey: boolean;
	/** The backup on the server is not that of the key that counts. */
	foreign: boolean;
	/** The replaced backups; `exists` is only about the one in use. */
	old: OldBackup[];
}

/** One way to open the key backup: a passkey or a recovery code. */
export interface BackupWrapper {
	id: Id;
	kind: 'passkey' | 'recoveryCode';
	/** The site the passkey belongs to. */
	rpId?: string;
	createdAt: number;
}

/** The text of an accepted message request, whose message cannot be read yet. */
export interface RequestText {
	requestId: Id;
	from: Id;
	/** Unverified: show it as plain text. */
	text: string;
	sentAt: number;
}

/** A message request (harmony-chat §3.3.1): a DM from someone new, joined once accepted. */
export interface DmRequest {
	id: Id;
	/** The sender's FID. */
	from: Id;
	conversationId: Id;
	name: string;
	/** The server the conversation is on, when it is not the sender's. */
	server?: string;
	/** The first message, as the sender wrote it (not verified). */
	text?: string;
	ignored: boolean;
	createdAt: number;
}

export type HoldReason = 'unapproved' | 'not_in_dm' | 'not_member' | 'unchecked';

/** The device that keeps this one from sending in a chat. */
export interface Held {
	userId: Id;
	/** A device of this account. */
	mine: boolean;
	reason: HoldReason;
}

export type BackendEvent =
	/** `late`: it was here already, unreadable; it takes its place and is nothing new. */
	| { type: 'message.created'; message: Message; late?: boolean }
	| { type: 'message.updated'; message: Message }
	| { type: 'message.deleted'; conversationId: Id; messageId: Id }
	| { type: 'typing'; conversationId: Id; userId: Id }
	/** A bot's commands in a community changed (harmony-chat §2.20.3); `commands` are all of that bot's. */
	| { type: 'commands.updated'; communityId: Id; bot: Id; commands: BotCommand[] }
	/** A thread was started or changed (renamed, archived, locked, new message). */
	| { type: 'thread.changed'; thread: ThreadInfo }
	| { type: 'thread.removed'; channelId: Id; threadId: Id }
	/** This member's read position in a thread changed (on any device). */
	| { type: 'thread.read'; channelId: Id; threadId: Id; lastRead: Id | null; mentions: number }
	| { type: 'presence'; userId: Id; presence: Presence }
	| { type: 'channel.created'; channel: Channel }
	/** Who can read some channel may have changed ({@link Backend.channelReaders}). */
	| { type: 'readers.changed' }
	| { type: 'conversation.created'; conversation: DirectConversation }
	| { type: 'conversation.pending'; conversationId: Id; pending: Id[] }
	| { type: 'conversation.personas'; conversationId: Id; personas: Record<Id, PersonaMark>; myPersona?: string; memberIds?: Id[] }
	/** `device`: a mark that the edit adds. Without one the message keeps its own, until `message.checked`. */
	| { type: 'message.edited'; conversationId: Id; messageId: Id; authorId: Id; content: string; device?: DeviceMark }
	/** Only the mark of a message changes: it is no new one. */
	| { type: 'message.checked'; conversationId: Id; messageId: Id; device?: DeviceMark }
	| { type: 'community.created'; community: Community; categories: Category[]; channels: Channel[]; voice?: Channel[] }
	| { type: 'community.removed'; communityId: Id; reason: string }
	| { type: 'channel.deleted'; communityId: Id; channelId: Id }
	| { type: 'dm.request'; request: DmRequest }
	| { type: 'approval.changed'; approval: Approval }
	| { type: 'approval.code'; code: string }
	| { type: 'signin.new'; notice: SignInNotice }
	| { type: 'signin.approved'; session: Id }
	/** A device that does not belong there is in an encrypted group (its user did not approve it, or
	 * is not in the DM): nothing is sent there, and a call there (`inCall`) goes silent. */
	| { type: 'signin.refused'; userId: Id; mine: boolean; reason: HoldReason; inCall: boolean; conversations: Id[] }
	/** Someone came to a group DM or left it. */
	| { type: 'participants.changed'; conversationId: Id }
	| { type: 'reaction.changed'; conversationId: Id; messageId: Id; tag: string; emoji?: string; pictures?: EmojiPicture[]; userId: Id; added: boolean; count: number }
	| { type: 'pins.changed'; conversationId: Id }
	/** An emoji or sticker of the community was added, renamed or deleted. */
	| { type: 'expressions.changed'; communityId: Id }
	/** A webhook of the community was created, renamed or deleted. */
	| { type: 'webhooks.changed'; communityId: Id }
	/** The community's name, channels, roles or members changed: load it again. */
	| { type: 'community.changed'; communityId: Id }
	| { type: 'read.updated'; conversationId: Id; lastReadId: Id | null; mentions: number }
	| { type: 'profile.updated'; profile: OwnProfile }
	| { type: 'status'; userId: Id; status: UserStatus }
	/** The rail arrangement or the pinned channels changed, on another device. */
	| { type: 'rail.changed'; layout: RailEntry[]; pins: Record<Id, Id[]> }
	/** A notification setting changed, on another device; null fields are cleared. */
	| { type: 'notif.changed'; scope: 'community' | 'channel'; id: Id; level: 'all' | 'mentions' | 'none' | null; mutedUntil: number | null }
	/** Someone else read up to a message; a null `upTo` retracts. */
	| { type: 'receipt'; conversationId: Id; userId: Id; upTo: Id | null; at: number | null }
	/** `resumed`: nothing was lost; without it what happened during the break was not told.
	 * `host` is the server it is about; `home` false: another server than the account's own. */
	| { type: 'connection'; connected: boolean; resumed?: boolean; host?: string; home?: boolean }
	/** Another server does not answer (its communities are not in the list), or answers again. */
	| { type: 'host.unavailable'; host: string; communityIds: Id[] }
	| { type: 'host.available'; host: string }
	/** The session is over; `message` says so to the user. */
	| { type: 'session.ended'; message: string }
	/** Comes after `session.ended`, by up to half a minute: who signed this device out. */
	| { type: 'signed.out'; by: SignedOutBy }
	/** The devices signed out whose keys still count changed; empty when all is done. */
	| { type: 'signouts.pending'; sessions: Id[] }
	| { type: 'backup.changed'; status: BackupStatus };

/** What the caller may do in a community (desktop `ModPerms`; `wasm-map.ts` `modPerms`). */
export interface ModPerms {
	auditLog: boolean;
	reports: boolean;
	manageCommunity: boolean;
	manageChannels: boolean;
	kick: boolean;
	ban: boolean;
	manageRoles: boolean;
	bypassSlowmode: boolean;
	manageExpressions: boolean;
	pinMessages: boolean;
	manageMessages: boolean;
	mentionEveryone: boolean;
	owner: boolean;
	createInvite: boolean;
	manageWebhooks: boolean;
	/** May start threads and forum posts (`CREATE_THREADS`). */
	createThreads: boolean;
	/** May write in threads (`SEND_MESSAGES_IN_THREADS`). */
	sendInThreads: boolean;
	/** May rename, archive, lock and delete any thread (`MANAGE_THREADS`). */
	manageThreads: boolean;
	/** May write in announcement channels (`POST_ANNOUNCEMENTS`). */
	postAnnouncements: boolean;
	/** Voice: `MUTE_MEMBERS`, `DEAFEN_MEMBERS`, `MOVE_MEMBERS` (absent in a mock). */
	muteMembers?: boolean;
	deafenMembers?: boolean;
	moveMembers?: boolean;
}

/** A role with its permission bits (desktop `RoleInfo`). `color` is `[r, g, b]`. */
export interface RoleInfo {
	id: Id;
	name: string;
	color: [number, number, number] | null;
	position: number;
	permissions: bigint;
	hoist: boolean;
	mentionable: boolean;
}

/** The roles of a community, highest first, and where the caller stands (desktop `RoleSet`). */
export interface RoleSet {
	community: Id;
	owner: boolean;
	position: number;
	permissions: bigint;
	roles: RoleInfo[];
}

export interface RolePatch {
	name: string;
	color: [number, number, number] | null;
	permissions: bigint;
	hoist: boolean;
	mentionable: boolean;
}

export interface Overwrite {
	kind: 'role' | 'member';
	id: Id;
	allow: bigint;
	deny: bigint;
}

/** The overwrites of a channel or category, with its category's (desktop `ChannelPerms`). */
export interface ChannelPerms {
	overwrites: Overwrite[];
	inherit: boolean;
	hasParent: boolean;
	parentName: string;
	parent: Overwrite[];
}

export interface AuditItem {
	id: string;
	actor: Id;
	action: string;
	target?: string;
	reason?: string;
	detail: string;
	at: number;
}

export interface AuditPage {
	items: AuditItem[];
	next?: string;
}

export interface ReportItem {
	id: string;
	community: Id;
	channel: Id;
	message?: Id;
	reporter: Id;
	author?: Id;
	reason: string;
	comment: string;
	status: string;
	rule?: string;
	evidence?: string;
	createdAt: number;
}

export type ReportAction = 'dismiss' | 'resolve' | 'deleteMessage' | 'kick' | 'ban' | { timeout: number };
export type MemberAction = 'kick' | 'ban' | { timeout: number };

/** A content rule as the moderation screen edits it. */
export interface RuleSpec {
	id: string;
	name: string;
	regex: boolean;
	patterns: string[];
	block: boolean;
	flag: boolean;
}

export interface WebhookInfo {
	id: Id;
	community: Id;
	channel: Id;
	name: string;
	avatarUrl?: string;
}

/** Whether a community may be created on a server, and what to tell the user. */
export interface CreationCheck {
	allowed: boolean;
	note: string;
	host: string;
}

/** A place in the channel list: the sidebar's groups (`-` is the group without a category). */
export interface Placement {
	id: Id;
	position: number;
	parent: Id | null;
}

/** A folder in the server rail: a name and a colour (`#rrggbb`), both optional, around some communities. */
export interface Folder {
	id: Id;
	name: string | null;
	color: string | null;
	communities: Id[];
}

/** One place in the server rail, in the order the user arranged them. */
export type RailEntry = { community: Id } | { folder: Folder };

/** Something in the rail that can be dragged or have a menu. */
export type RailItem = { community: Id } | { folder: Id };

/** Where someone stopped reading a channel (a read receipt, harmony-chat §2.10.1). */
export interface ReadReceipt {
	user: Id;
	upTo: Id;
	/** When they read it, if the host said (ms). */
	at: number | null;
}

/** Whether the user shares their own reading, and the per-DM overrides. */
export interface ReceiptSettings {
	send: boolean;
	overrides: Record<Id, boolean>;
}

/** Who may message the user without a request (harmony-chat §5.6). */
export interface DmPrivacy {
	/** `nobody` (everyone sends a request), `community` or `anyone`. */
	dmFrom: string;
	/** The community switches that were set explicitly. */
	communities: Record<Id, boolean>;
}

/** A personal invite link of the signed-in user. */
export interface DmInvite {
	code: string;
	link: string;
	expiresAt: number | null;
	uses: number;
	maxUses: number | null;
}

/** The notification settings of the user (harmony-chat §2.21.3), by community and channel. */
export interface NotifSettings {
	communities: Record<Id, { level: 'all' | 'mentions' | 'none' | null; mutedUntil: number | null }>;
	channels: Record<Id, { level: 'all' | 'mentions' | 'none' | null; mutedUntil: number | null }>;
}

/** A persona of the account, besides the root identity (core §3.4, §8). */
export interface PersonaInfo {
	pid: string;
	displayName?: string;
	bio?: string;
	/** Images of the account's chat provider. */
	avatar?: string;
	banner?: string;
}

/** What a verified persona certificate presents in a place (a community or a DM). */
export interface PersonaMark {
	pid: string;
	displayName?: string;
	bio?: string;
	/** An image of the persona's owner. */
	avatar?: string;
	/** An image of the persona's owner, above its profile. */
	banner?: string;
	/** There is a persona that could not be checked: nothing is known of it (`pid` is empty),
	 * and nothing of the account may show for it. */
	unchecked?: boolean;
}

/** An API key of a bot, without its secret. */
export interface BotKeyInfo {
	id: Id;
	name: string;
	/** The last characters of the key, to tell keys apart. */
	hint: string;
}

/** An automated actor of the signed-in person. */
export interface BotInfo {
	id: Id;
	username: string;
	/** `username@server`, what people see in communities. */
	fid: string;
	name: string;
	keys: BotKeyInfo[];
}

/** A bot just made, with the secret of its first key. The secret is shown once. */
export interface BotCreated {
	bot: BotInfo;
	secret: string;
}

/** A key just made. The secret is shown once. */
export interface KeyCreated {
	key: BotKeyInfo;
	secret: string;
}

/** A command invoked as a command, not as text (harmony-chat §2.20.4). */
export interface CommandUse {
	bot: Id;
	name: string;
	options: [string, string | number][];
}

/** A user in the administration. */
export interface AdminUser {
	id: Id;
	username: string;
	name: string;
	email: string;
	isAdmin: boolean;
	/** Administrator because of the server's `ADMIN_EMAIL`: the flag cannot remove it. */
	adminByConfig: boolean;
	disabled: boolean;
	/** ms */
	lastSeen?: number;
}

/** A user with their passkeys and Harmony sessions. */
export interface AdminUserDetail {
	user: AdminUser;
	passkeys: PasskeyInfo[];
	sessions: { id: Id; device: string; lastActive: number }[];
}

export interface SignupLinkInfo {
	id: Id;
	url: string;
	expires: string;
	usesLeft: number;
}

/** The server settings of the administration. */
export interface AdminSettings {
	/** Whether people may sign up with a signup link. */
	signups: boolean;
	emailLoginCodes: boolean;
	/** Whether the identity provider can send mail at all. */
	smtpConfigured: boolean;
	/** `everyone` or `admins` for this server's people. */
	localCreation: string;
	/** `nobody`, `allowlist` or `everyone` for people of other servers. */
	foreignCreation: string;
	/** The domains `allowlist` admits, comma separated. */
	foreignAllow: string;
}

/** A login link a server administrator made for this account (Settings, Sessions). */
export interface AdminLinkInfo {
	createdBy: string;
	createdAt: number;
	expiresAt: number;
	/** Somebody signed in while it was valid. */
	used: boolean;
}

/** Where a persona is chosen (desktop `PersonaFor`). */
export type PersonaFor =
	| { kind: 'join'; code: string }
	| { kind: 'create'; name: string; host: string | null }
	| { kind: 'dm'; users: Id[] }
	| { kind: 'community'; id: Id }
	| { kind: 'dmShown'; id: Id };

/** The members of a community with its roles; `myPersona` is the persona (its ID) the signed-in user presents there. */
export interface MemberList {
	roles: Role[];
	members: Member[];
	users: User[];
	mentionEveryone?: boolean;
	manageExpressions?: boolean;
	perms?: ModPerms;
	myPersona?: string;
}
