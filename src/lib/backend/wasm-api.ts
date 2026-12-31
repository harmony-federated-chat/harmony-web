// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * The part of the `harmony-wasm` package (`src/lib/wasm/`, built by scripts/build-wasm.sh) the
 * web app uses, as plain types. The package is generated and not committed, so the app does not
 * import its declarations: `WasmBackend` takes a module of this shape, which the real package
 * is and a unit test can fake. Names and shapes follow `harmony_wasm.d.ts`.
 */

/** An attachment of a message body; the rest is the key material, passed back as it came. */
export interface AttachmentRef {
	id: string;
	name: string;
	mime: string;
	size: number;
	width: number | null;
	height: number | null;
	[key: string]: unknown;
}

export interface EmojiPicture {
	id: string;
	size: number;
	animated: boolean;
	digest: string;
	[key: string]: unknown;
}

export interface RawEmojiGroup {
	community_id: string;
	community_name: string;
	host: string;
	community_icon: string | null;
	own: boolean;
	sendable: boolean;
	emoji: RawEmoji[];
}

export interface ChatReaction {
	tag: string;
	emoji: string | null;
	/** Of an emoji from outside the community. */
	pictures?: EmojiPicture[];
	count: number;
	me: boolean;
}

export interface ReadState {
	channel_id: string;
	last_read_id: string | null;
	mention_count: number;
}

export interface ChatThread {
	id: string;
	channel_id: string;
	community_id?: string | null;
	name: string;
	owner: string;
	origin_message_id?: string | null;
	first_message_id?: string | null;
	archived: boolean;
	locked: boolean;
	auto_archive_minutes: number;
	last_activity_at: number;
	last_message_id?: string | null;
	message_count: number;
	created_at: number;
	last_read_id?: string | null;
	mention_count: number;
}

export interface ThreadReadPosition {
	fid: string;
	last_read_id: string;
}

export interface ThreadPatch {
	name?: string;
	archived?: boolean;
	locked?: boolean;
	auto_archive_minutes?: number;
}

export interface Pin {
	pinned_by: string;
	pinned_at: number;
	message: ChatMessage;
}

export type RawStatusEmoji = { unicode: string } | { custom: { community_id: string; id: string; name: string } };
export interface RawCustomStatus {
	emoji?: RawStatusEmoji | null;
	text?: string | null;
	expires_at?: number | null;
}
export interface RawActivity {
	kind: 'playing' | 'listening' | 'watching' | 'working_on';
	text: string;
}
export interface RawUserStatus {
	custom: RawCustomStatus | null;
	activity: RawActivity | null;
}

export interface SessionRecord {
	id: string;
	session_id: string | null;
	issued_at: number;
	last_seen_at: number;
	client_hint: string | null;
	current: boolean;
}
export interface AccountMe {
	username: string;
	display_name: string;
	email: string | null;
	is_admin: boolean;
	passkeys: { id: string; name: string; created_at: string }[];
}
export interface RawAccessLink {
	url: string;
	token: string;
	expires_at: number;
}
export interface RawMember {
	fid: string;
	nick: string | null;
	roles: string[];
	joined_at: number;
	/** A persona certificate, to verify with `verifyPersona` before showing it. */
	persona?: unknown;
}

export interface PersonaRecord {
	pid: string;
	display_name: string | null;
	bio: string | null;
	avatar: string | null;
	banner: string | null;
}
export interface PersonaShown {
	pid: string;
	display_name: string | null;
	bio: string | null;
	avatar: string | null;
	banner: string | null;
}

/** A persona that could not be checked. `unknown`: its certificates are not known yet. */
export interface PersonaUnchecked {
	unchecked: true;
	unknown: boolean;
}
export interface BotKeyRecord {
	id: string;
	name: string;
	hint: string;
	created_at: number;
	last_used_at: number | null;
}
export interface BotRecord {
	id: string;
	username: string;
	fid: string;
	name: string;
	created_at: number;
	keys: BotKeyRecord[];
}
export interface AdminUserRecord {
	id: string;
	username: string;
	display_name: string;
	email: string | null;
	is_admin: boolean;
	admin_by_config: boolean;
	disabled: boolean;
	last_seen_at: number | null;
}
export interface SignupLinkRecord {
	id: string;
	url: string;
	expires_at: string;
	usage_limit: number;
	usage_count: number;
}
/** A report in the administration's inbox (times are UNIX seconds). `reason` is null for a
 * request, `author` for a server; `community` and `moderators` are left out where there is none. */
export interface OperatorReportRecord {
	id: string; kind: 'message' | 'request' | 'server'; reason: string | null; created_at: number;
	reporter: string; author: string | null; domain: string | null;
	community?: { id: string; name: string; deleted?: boolean } | null;
	status: 'open' | 'resolved' | 'dismissed';
	moderators?: 'open' | 'resolved' | 'dismissed' | null;
}
/** An opened report: `comment` is the reporter's, `note` the administrator's. */
export interface OperatorReportDetailRecord extends OperatorReportRecord {
	comment: string | null; note: string | null; by: string | null; at: number | null;
	messages: { author: string | null; at: number | null; text: string; attachments: number }[];
	sealed: boolean;
}
/** A community as the administration lists it; `closed` is null or left out when it is open. */
export interface AdminCommunityRecord {
	id: string; name: string; owner: string; members: number; reports: number; created_at: number;
	closed?: { by: string; at: number; note: string | null } | null;
}
export interface ServerSettingsRecord {
	community_creation: { local: string; foreign: string; foreign_allow: string[] };
	allow_signups: string;
	email_login_codes: boolean;
	smtp_configured: boolean;
}
/** Another server as the administration lists it (times are UNIX seconds). */
export interface ServerRecord {
	domain: string;
	people: number;
	members: number;
	reports: number;
	last_seen_at: number | null;
	blocked: 'no' | 'config' | 'admin';
	subdomains: boolean | null;
	covered_by: string | null;
	note: string | null;
	by: string | null;
	at: number | null;
}

export interface AdminLoginLinkRecord {
	kind: string;
	created_by: string;
	created_at: number;
	expires_at: number;
	session_record: string | null;
}

export type ProfileState = 'unchecked' | 'verified' | 'unsigned' | 'invalid';
export type ProfileProblem = 'signed_before' | 'no_answer' | 'in_future' | 'malformed' | 'other_actor' | 'bad_signature' | 'untrusted' | 'unapproved';
/** Values of the own profile as `Profile` has them; `""` is a field visibly without one. */
export type ProfileField = 'display_name' | 'bio' | 'avatar' | 'banner';
export type ShownProfile = Partial<Record<ProfileField, string>>;
/** A change of the own profile: a field left out stays, `null` clears it. */
export type ProfileEdit = Partial<Record<ProfileField, string | null>>;

export interface Profile {
	fid: string;
	display_name: string | null;
	avatar: string | null;
	bot: boolean;
	bio: string | null;
	banner: string | null;
	created_at: number | null;
	name_from_account: boolean;
	state: ProfileState;
	problem: ProfileProblem | null;
	outdated: boolean;
	name_signed: boolean;
	to_confirm: ShownProfile | null;
}

export interface ChatMessageBody {
	text: string;
	format: string;
	reply_to: string | null;
	silent: boolean;
	/** `unapproved` and `approvalUnanswered` are shown; `approvalPending` is not known yet. */
	verification: string;
	attachments: AttachmentRef[];
	/** The pictures of emoji from outside the community, by `id`. */
	expressions?: { kind: 'emoji'; id: string; name: string; picture: EmojiPicture }[];
	/** The id of the community sticker this message is. */
	sticker: string | null;
	/** Set when a webhook posted the message. It is not encrypted. */
	webhook?: { id: string; name: string };
}

/** `state` `ready` has `body`; `pending` may become readable (a `messageDecrypted` event);
 * `rejected` must not be shown. */
export interface ChatMessage {
	/** The name its sender gave it (`sendMessage`'s `client_ref`); not on a webhook's. */
	client_ref?: string;
	id: string;
	channel_id: string;
	author: string;
	session_id: string;
	created_at: number;
	edited: boolean;
	thread_id: string | null;
	reactions?: ChatReaction[];
	/** Only on what was just sent: the emoji ids whose picture was not sent along. */
	dropped_pictures?: string[];
	state: 'ready' | 'pending' | 'rejected';
	body?: ChatMessageBody;
	pending?: 'epoch' | 'key' | 'verify';
	reason?: string;
}

export interface MessagePage {
	items: ChatMessage[];
	has_more_before: boolean;
	has_more_after: boolean;
}

export interface MessageQuery {
	before?: string;
	after?: string;
	around?: string;
	limit?: number;
	thread_id?: string;
}

export interface SignIn {
	session_id: string;
	client_hint: string | null;
	sign_in_method: string;
	approver_session: string | null;
	signed_in_at: number;
	approved: boolean;
}

export interface RequestText {
	request_id: string;
	from: string;
	text: string;
	sent_at: number;
	requested_at: number;
}

export interface DmRequest {
	id: string;
	from: string;
	host: string;
	channel_id: string;
	channel_type: 'dm' | 'group_dm';
	created_at: number;
	ignored: boolean;
	display_name: string | null;
	avatar: string | null;
	message: { text: string; sent_at: number; signature_checked: boolean } | null;
}

/** The harmony-chat objects, as the server sends them; only the fields the app reads. */
export interface Community {
	id: string;
	/** The server that keeps the community. */
	host?: string;
	name: string;
	owner?: string | null;
	description?: string | null;
	icon?: string | null;
	banner?: string | null;
	federation_policy?: { mode: string; domains: string[] };
}

/** Why nothing is sent in a group (`HoldReason` of the library). */
export type HoldReason = 'unapproved' | 'not_in_dm' | 'not_member' | 'unchecked';

/** Who came to a group DM and who left it, when this device noticed. */
export interface ParticipantChange {
	at: number;
	added: string[];
	removed: string[];
}

export interface Channel {
	id: string;
	type: string;
	overwrites?: RawOverwrite[];
	inherit_overwrites?: boolean;
	/** Not everyone in the community reads it: the library's word, from what it encrypts for. */
	private?: boolean;
	slowmode_seconds?: number;
	community_id?: string | null;
	name?: string | null;
	topic?: string | null;
	parent_id?: string | null;
	position?: number;
	recipients?: string[] | null;
	/** The server that keeps the channel. */
	host?: string;
	/** The persona certificates the participants present here, by FID. */
	personas?: Record<string, unknown>;
	last_message_id?: string | null;
	created_at?: number;
	request?: boolean;
	pending_recipients?: string[];
}

export interface Role {
	id: string;
	name: string;
	color?: number | null;
	position: number;
	hoist: boolean;
	/** Permission bits as a decimal string. */
	permissions?: string;
	mentionable?: boolean;
}

export interface Member {
	community_id: string;
	fid: string;
	nick?: string | null;
	roles: string[];
	persona?: unknown;
}

export interface CommunityView {
	community: Community;
	channels: Channel[];
	roles?: Role[];
	/** The caller's membership. */
	me?: Member | null;
}

/** The slash commands of one bot. */
export interface BotCommands {
	bot: string;
	commands: { name: string; description: string; options: { name: string; description: string; type: string; required: boolean }[] }[];
}

export interface Paged<T> {
	items: T[];
	next?: unknown;
}

/** What became of the key of a device that was signed out: `revoked` (nobody believes it any
 * more), `no_key` (it had none), `pending` (it still counts; the client tries again at every
 * connection), `unsupported` (it still counts; the server is too old) or `not_approved` (it still
 * counts; this device may not take keys away). The session has ended in every case. */
export type KeyRemoval = 'revoked' | 'no_key' | 'pending' | 'unsupported' | 'not_approved';

/** The backup key after a loss: `none` (there is no backup), `replaced` (nothing left to do),
 * `needs_new_way` (it has a new key, and the user needs a new recovery code or passkey; it can
 * wait), `known` (the lost device knows the key and it still counts) or `unchecked` (it could not
 * be told whether this device has the current key, so nothing was done about it). */
export type LostBackup = 'none' | 'known' | 'replaced' | 'needs_new_way' | 'unchecked';

/** What came of `reportLost`; `sessions` are all that were signed out. */
export interface LostReport {
	key: KeyRemoval;
	sessions: string[];
	backup: LostBackup;
}

/** What came of `signOutOthers`: how many sessions ended, and what became of their keys. */
export interface OthersSignedOut {
	count: number;
	key: KeyRemoval;
}

/** A device that was approved through a lost one ("Are these yours?"). `by_backup`: with the
 * recovery code or a passkey; `current`: this device, which always stays. */
export interface ApprovedDevice {
	session_id: string;
	approved_at: number;
	by_backup: boolean;
	current: boolean;
}

/** Who signed out this device. `name` is null if this device never saw it in the list. */
export interface SignedOutBy {
	session_id: string | null;
	name: string | null;
	at: number;
	reason: 'signed_out' | 'lost';
}

/** A key backup whose key was replaced after a loss: still readable with what opened it before.
 * `finished`: all of it is in the new backup, and it goes after 30 days. `read`: how much of it
 * this device has; null without its key. */
export interface OldBackup {
	vault_id: string;
	frozen_at: number;
	record_count: number;
	has_recovery_code: boolean;
	has_passkey: boolean;
	finished: boolean;
	/** When it is removed for good (ms), once it is `finished`. */
	goes_at: number | null;
	read: 'unread' | 'read' | 'partly' | null;
}

export interface VaultStatus {
	exists: boolean;
	this_device_holds_key: boolean;
	has_recovery_code: boolean;
	has_passkey: boolean;
	record_count: number;
	/** The key was replaced after a loss: the user needs a new recovery code or passkey. */
	needs_new_way: boolean;
	/** The new key has not arrived here from the other devices. */
	waits_for_key: boolean;
	/** The backup on the server is not the one of the key that counts, which this device holds. */
	foreign: boolean;
	/** The backups whose key was replaced; `exists` is only about the one in use. */
	old: OldBackup[];
}

export interface VaultWrapper {
	id: string;
	kind: 'prf' | 'recovery';
	credential_id?: string;
	rp_id?: string;
	created_at: number;
}

import type { VoiceWireEvent, WasmVoice } from '../voice/wire';

export type ChatEvent =
	| VoiceWireEvent
	| { type: 'profileUpdated'; profile: Profile }
	| { type: 'connected'; host: string; home: boolean; resumed: boolean }
	| { type: 'hostUnavailable'; host: string; communityIds: string[] }
	| { type: 'hostAvailable'; host: string }
	| { type: 'certRenewed'; cert_pem: string }
	| { type: 'sessionEnded'; reason: string }
	| { type: 'disconnected'; host: string; home: boolean; reason: string }
	| { type: 'closed'; reason: string }
	/** Another tab wrote the encryption state: this client stores nothing more. */
	| { type: 'storeTaken' }
	| { type: 'messageCreated' | 'messageDecrypted'; message: ChatMessage }
	| { type: 'messageUpdated'; channel_id: string; message_id: string; author: string; body: ChatMessageBody | null }
	| { type: 'senderChecked'; channel_id: string; message_id: string; verification: string }
	| { type: 'messageDeleted'; channel_id: string; id: string }
	| { type: 'communityCreated'; community: CommunityView }
	| { type: 'communityUpdated'; community: Community }
	| { type: 'communityRemoved'; community_id: string; reason: string }
	| { type: 'channelCreated' | 'channelUpdated' | 'dmCreated' | 'dmUpdated'; channel: Channel }
	| { type: 'channelDeleted'; id: string; community_id: string }
	| { type: 'dmRemoved'; id: string; reason: string }
	| { type: 'memberJoined'; member: Member }
	| { type: 'memberRemoved'; community_id: string; fid: string }
	| { type: 'communityChanged'; community_id: string }
	| { type: 'reactionAdded'; channel_id: string; message_id: string; tag: string; emoji: string | null; pictures?: EmojiPicture[]; fid: string; count: number }
	| { type: 'reactionRemoved'; channel_id: string; message_id: string; tag: string; fid: string; count: number }
	| { type: 'typing'; channel_id: string; fid: string; until: number }
	| { type: 'presence'; fid: string; status: string; host?: string; custom_status?: RawCustomStatus | null; activity?: RawActivity | null }
	| { type: 'statusUpdated'; status: RawUserStatus }
	| { type: 'pinsChanged'; channel_id: string }
	| { type: 'expressionsChanged'; community_id: string }
	| { type: 'webhooksChanged'; community_id: string }
	| { type: 'commandsUpdated'; community_id: string; bot: string; commands: BotCommands['commands'] }
	| { type: 'ready'; host: string; presences: { fid: string; status: string; host?: string; custom_status?: RawCustomStatus | null; activity?: RawActivity | null }[] }
	| { type: 'readStateUpdated'; state: ReadState }
	| { type: 'spacesUpdated'; items: Space[] }
	| { type: 'notificationSettingsUpdated'; scope: 'community' | 'channel'; id: string; community_id: string | null; level: 'all' | 'mentions' | 'none' | null; muted_until: number | null }
	| { type: 'threadChanged'; thread: ChatThread }
	| { type: 'threadRemoved'; channel_id: string; thread_id: string }
	| { type: 'threadReadState'; thread_id: string; channel_id: string; last_read_id: string | null; mention_count: number }
	| { type: 'threadReadReceipt'; thread_id: string; channel_id: string; fid: string; last_read_id: string | null }
	| { type: 'readReceipt'; channel_id: string; fid: string; last_read_id: string | null; read_at: number | null }
	| { type: 'keysUpdated' }
	| { type: 'groupLeft'; group_id: string }
	| { type: 'approvalNeeded' }
	| { type: 'deviceApproved'; session_id: string }
	| { type: 'deviceRefused'; host: string; group_id: string; fid: string; session_id: string; reason: HoldReason; call: string | null; channel_ids: string[] }
	| { type: 'participantsChanged'; channel_id: string }
	/** After `closed`: another device signed this one out. */
	| { type: 'signedOut'; by: SignedOutBy }
	/** The devices signed out whose keys still count changed; empty when all is done. */
	| { type: 'signOutsPending'; sessions: string[] }
	| { type: 'backupChanged'; status: VaultStatus }
	| { type: 'newSignIn'; sign_in: SignIn }
	| { type: 'dmRequest'; request: DmRequest }
	| { type: 'verificationCode'; session_id: string; code: string }
	| { type: 'other'; name: string };

export interface PrfProvider {
	rpId?: string;
	register(salt: Uint8Array): Promise<unknown>;
	evaluate(credentialId: Uint8Array, salt: Uint8Array): Promise<Uint8Array | ArrayBuffer>;
}

export interface WasmSession {
	readonly fid: string;
	readonly sessionId: string;
	readonly serverUrl: string;
	/** Ends this session on the server: for one that is not going to be used. */
	end(): Promise<void>;
}

export interface WasmSignedIn {
	enroll(): Promise<WasmSession>;
}

export interface WasmLogin {
	readonly authorizeUrl: string;
	save(): string;
	finish(callbackUrl: string): Promise<WasmSignedIn>;
}

export interface WasmStepUp {
	readonly authorizeUrl: string;
	save(): string;
	finish(callbackUrl: string): string;
	matchesState(query: string): boolean;
}

export type EndCheck = 'goesOn' | 'unknown' | 'ended' | 'deleted';

export interface WasmKeyStore {
	load(name: string): Promise<WasmSession | undefined>;
	save(name: string, session: WasmSession): Promise<void>;
	/** The user signs out: the session, its encryption state and, with the last session, the
	 * local storage key are deleted. With `sessionId` only if that is the session saved. */
	remove(name: string, sessionId?: string): Promise<void>;
	/** Asks the server whether a session that the user did not sign out of is over. `ended`: it said
	 * so for the first time and nothing is deleted yet; ask again after 30 s or more, also at a later
	 * start. `deleted`: it said so again, or the session was gone. `unknown`: it did not say. */
	checkEnded(name: string, sessionId: string): Promise<EndCheck>;
	/** Who signed out the session the server ended; null if nobody says, undefined if none was. */
	ended(): Promise<SignedOutBy | null | undefined>;
	/** Deletes the encryption state that no saved session needs. */
	sweep(): Promise<void>;
	/** Puts a renewed certificate into the saved session; nothing if it is gone or newer. */
	saveCertificate(name: string, certPem: string): Promise<void>;
}

/** Errors a `ChatClient` promise rejects with carry a `name` where the app reacts to them. */
export type ChatErrorName =
	| 'StepUpRequired'
	/** `start`: by this computer's clock the certificate has run out. */
	| 'SessionExpired'
	/** `start`: a 401, from the server or something in between. */
	| 'SessionRefused'
	| 'NoVault'
	/** The channel was private when the send began and is not any more; nothing was sent. */
	| 'ChannelOpened'
	| 'VaultKeyWrong'
	| 'VaultLocked'
	| 'NoPasskey'
	| 'PrfUnavailable'
	/** This device cannot start fresh again: sign in again first. */
	| 'RootAlready'
	/** That code or passkey is from before a loss: it opens the old history, approves nothing. */
	| 'BackupReplaced'
	/** The new backup key has not arrived here. */
	| 'BackupKeyMissing'
	/** The backup on the server is not the one of this account's key: delete it first. */
	| 'BackupForeign'
	| 'SignInRefused'
	| 'SignInExpired';

export interface RawEmoji {
	id: string;
	community_id: string;
	name: string;
	animated: boolean;
}

export interface RawSticker {
	id: string;
	community_id: string;
	name: string;
	description: string | null;
	animated: boolean;
}

/** A space-list entry (harmony-chat §5.2): a community, a DM or a folder of the rail. */
export interface Space {
	key: string;
	host: string;
	kind: 'community' | 'dm' | 'folder';
	id: string;
	position: number;
	name?: string;
	color?: string;
	folder?: string;
	pinned?: string[];
}

export interface NotificationSetting {
	community_id: string | null;
	channel_id: string | null;
	level: 'all' | 'mentions' | 'none' | null;
	muted_until: number | null;
}

export interface PushSubscription {
	id: string;
	session_id: string;
	endpoint: string;
	created_at: number;
}

export interface NotificationSettings {
	communities: NotificationSetting[];
	channels: NotificationSetting[];
}

/** A change: a missing field stays, null clears it. */
export interface NotificationUpdate {
	level?: 'all' | 'mentions' | 'none' | null;
	muted_until?: number | null;
}

export interface ReadPosition {
	fid: string;
	last_read_id: string;
	read_at: number | null;
}

export interface ReadReceiptPrefs {
	send: boolean;
	overrides: Record<string, boolean>;
}

export interface DmSettings {
	dm_from: string;
	communities: Record<string, boolean>;
}

/** An invite as the server sends it (community or personal). */
export interface RawInvite {
	code: string;
	expires_at?: number | null;
	uses?: number;
	max_uses?: number | null;
	[key: string]: unknown;
}

export interface WasmChat extends WasmVoice {
	readonly fid: string;
	readonly sessionId: string;
	/** Disconnects and stores nothing more; resolves once what was to be stored is. */
	close(): Promise<void>;
	/** Ends the session and leaves the key approved; the user's sign-out is `signOut`. */
	logout(): Promise<void>;
	listCommunities(): Promise<Community[]>;
	unavailableHosts(): Promise<{ host: string; community_ids: string[] }[]>;
	getCommunity(id: string): Promise<CommunityView>;
	createCommunity(name: string): Promise<CommunityView>;
	createInvite(community: string, invite?: unknown): Promise<{ code: string }>;
	acceptInvite(code: string): Promise<Record<string, unknown>>;
	previewInviteOn(domain: string, code: string): Promise<Record<string, unknown>>;
	acceptInviteOn(domain: string, code: string): Promise<Record<string, unknown>>;
	acceptDmInvite(domain: string, code: string): Promise<Channel>;
	/** The server's list, and everybody else who can read the community's encrypted chats. */
	allMembers(community: string): Promise<Member[]>;
	channelReaders(channel: string): Promise<string[] | undefined>;
	listDms(): Promise<Channel[]>;
	/** A group, only made when everyone can be asked (else a `PeerUnavailable` error). */
	createGroup(recipients: string[], name?: string, pid?: string): Promise<{ channel: Channel; not_asked: string[] }>;
	/** Also asks somebody again who is in the group and has not accepted. */
	addDmRecipient(channel: string, fid: string): Promise<Channel>;
	findDm(peer: string): Promise<Channel | null>;
	startDm(peer: string, first: string): Promise<Channel>;
	/** As `startDm`, presenting persona `pid` from the first message. */
	startDmAs(peer: string, first: string, pid: string): Promise<Channel>;
	listDmRequests(): Promise<DmRequest[]>;
	requestTexts(channel: string): Promise<RequestText[]>;
	acceptDmRequest(request: string): Promise<Channel>;
	listSpaces(): Promise<Space[]>;
	putSpace(space: Space): Promise<Space>;
	deleteSpace(key: string): Promise<void>;
	vapidKey(hostId?: string): Promise<Uint8Array>;
	registerPushSubscription(endpoint: string, p256dh: string, auth: string, hostId?: string): Promise<PushSubscription>;
	pushSubscriptions(): Promise<PushSubscription[]>;
	deletePushSubscription(id: string): Promise<void>;
	notificationSettings(): Promise<NotificationSettings>;
	setCommunityNotifications(community: string, update: NotificationUpdate): Promise<NotificationSetting>;
	setChannelNotifications(channel: string, update: NotificationUpdate): Promise<NotificationSetting>;
	readPositions(channel: string, max: number): Promise<ReadPosition[]>;
	readReceiptPrefs(): Promise<ReadReceiptPrefs>;
	setReadReceipts(send: boolean): Promise<ReadReceiptPrefs>;
	setDmReadReceipts(dm: string, send: boolean | null): Promise<ReadReceiptPrefs>;
	ignoreDmRequest(request: string, ignored: boolean): Promise<void>;
	blockDmRequest(request: string, report: boolean): Promise<void>;
	dmSettings(): Promise<DmSettings>;
	setDmFrom(value: string): Promise<DmSettings>;
	setCommunityDms(community: string, allow: boolean | null): Promise<DmSettings>;
	createDmInvite(): Promise<RawInvite>;
	listDmInvites(): Promise<RawInvite[]>;
	revokeInvite(code: string): Promise<void>;
	sendMessage(
		channel: string,
		draft: { text?: string; reply_to?: string | null; attachments?: AttachmentRef[]; mentions?: { users: string[]; roles: string[]; everyone: boolean }; sticker?: string; client_ref?: string }
	): Promise<ChatMessage>;
	listThreads(channel: string, before?: number | null): Promise<ChatThread[]>;
	startThread(channel: string, message: string, name: string): Promise<ChatThread>;
	createForumPost(
		channel: string,
		title: string,
		draft: { text?: string; attachments?: AttachmentRef[]; mentions?: { users: string[]; roles: string[]; everyone: boolean }; sticker?: string; client_ref?: string }
	): Promise<ChatThread>;
	sendThreadMessage(
		channel: string,
		thread: string,
		draft: { text?: string; reply_to?: string | null; attachments?: AttachmentRef[]; mentions?: { users: string[]; roles: string[]; everyone: boolean }; sticker?: string; client_ref?: string }
	): Promise<ChatMessage>;
	updateThread(channel: string, thread: string, patch: ThreadPatch): Promise<ChatThread>;
	deleteThread(channel: string, thread: string): Promise<void>;
	markThreadRead(channel: string, thread: string, message: string): Promise<void>;
	threadReadPositions(channel: string, thread: string): Promise<ThreadReadPosition[]>;
	editMessage(channel: string, message: string, text: string): Promise<string[]>;
	deleteMessage(channel: string, message: string): Promise<void>;
	addReaction(channel: string, message: string, emoji: string): Promise<string[]>;
	joinReaction(channel: string, message: string, tag: string): Promise<void>;
	leaveReaction(channel: string, message: string, tag: string): Promise<void>;
	removeReaction(channel: string, message: string, emoji: string): Promise<void>;
	listReactors(channel: string, message: string, tag: string): Promise<string[]>;
	fileLimit(channel: string): { bytes: number; megabytes: number };
	uploadAttachment(channel: string, name: string, mime: string, data: Uint8Array): Promise<AttachmentRef>;
	downloadAttachment(channel: string, attachment: AttachmentRef): Promise<Uint8Array>;
	/** What keeps this device from sending in the channel or DM; null if nothing. */
	held(channel: string): Promise<{ fid: string; session_id: string; reason: HoldReason } | null>;
	participantChanges(channel: string): Promise<ParticipantChange[]>;
	listPins(channel: string): Promise<Pin[]>;
	pinMessage(channel: string, message: string): Promise<void>;
	unpinMessage(channel: string, message: string): Promise<void>;
	sendTyping(channel: string): Promise<void>;
	/** Resolves once the keys are free to use. If it does not, the client is stuck. */
	keysFree(): Promise<void>;
	/** What the client is waiting for: neither content nor ids. */
	waiting(): Promise<{ keysInUse: boolean; sends: { ms: number; at: string; here: number }[] }>;
	setPresence(status: string): Promise<void>;
	focus(community: string | null): Promise<void>;
	listCommands(community: string): Promise<BotCommands[]>;
	sendCommand(channel: string, command: { bot: string; name: string; options: Record<string, string | number> }): Promise<ChatMessage>;
	personas(): Promise<PersonaRecord[]>;
	createPersona(pid: string, displayName: string): Promise<string>;
	deletePersona(pid: string): Promise<void>;
	editPersona(pid: string, displayName: string, bio: string): Promise<void>;
	setPersonaPicture(pid: string, banner: boolean, image: string): Promise<void>;
	setCommunityPersona(community: string, pid: string | null): Promise<void>;
	setDmPersona(channel: string, pid: string | null): Promise<void>;
	renewPersonas(): Promise<void>;
	verifyPersona(cert: unknown, scope: string): Promise<PersonaShown | PersonaUnchecked | null>;
	bots(): Promise<BotRecord[]>;
	createBot(username: string, name: string, proof?: string | null): Promise<{ bot: BotRecord; secret: string }>;
	deleteBot(id: string, proof?: string | null): Promise<void>;
	addBotKey(id: string, name: string, proof?: string | null): Promise<{ key: BotKeyRecord; secret: string }>;
	deleteBotKey(id: string, key: string, proof?: string | null): Promise<void>;
	adminLoginLinks(): Promise<AdminLoginLinkRecord[]>;
	adminUsers(search: string, page: number): Promise<{ users: AdminUserRecord[]; total: number; page: number; pages: number }>;
	adminServers(search: string, page: number): Promise<{ servers: ServerRecord[]; total: number; page: number; pages: number }>;
	adminBlockServer(domain: string, subdomains: boolean, note: string | null, proof?: string | null): Promise<ServerRecord>;
	adminUnblockServer(domain: string, proof?: string | null): Promise<void>;
	adminReports(status: string | null, kind: string | null, domain: string | null, page: number): Promise<{ reports: OperatorReportRecord[]; total: number; open: number; page: number; pages: number }>;
	adminReport(kind: string, id: string): Promise<OperatorReportDetailRecord>;
	adminSetReportStatus(kind: string, id: string, status: string, note: string | null): Promise<OperatorReportDetailRecord>;
	adminCommunities(search: string, page: number): Promise<{ communities: AdminCommunityRecord[]; total: number; page: number; pages: number }>;
	adminCloseCommunity(id: string, note: string | null, proof?: string | null): Promise<AdminCommunityRecord>;
	adminOpenCommunity(id: string, proof?: string | null): Promise<void>;
	adminDeleteCommunity(id: string, proof?: string | null): Promise<void>;
	adminUser(id: string): Promise<{ user: AdminUserRecord; passkeys: AccountMe['passkeys']; sessions: SessionRecord[] }>;
	adminCreateUser(username: string, email: string, name: string): Promise<AdminUserRecord>;
	adminUpdateUser(id: string, name: string, email: string, proof?: string | null): Promise<AdminUserRecord>;
	adminSetDisabled(id: string, disabled: boolean, proof?: string | null): Promise<AdminUserRecord>;
	adminSetAdmin(id: string, admin: boolean, proof?: string | null): Promise<AdminUserRecord>;
	adminDeleteUser(id: string, proof?: string | null): Promise<void>;
	adminUserLoginLink(id: string, minutes: number, proof?: string | null): Promise<RawAccessLink>;
	adminRemovePasskey(id: string, passkey: string, proof?: string | null): Promise<void>;
	adminRevokeSessions(id: string, session: string | null, proof?: string | null): Promise<void>;
	adminSignupLinks(): Promise<SignupLinkRecord[]>;
	adminCreateSignupLink(hours: number, uses: number): Promise<SignupLinkRecord>;
	adminDeleteSignupLink(id: string): Promise<void>;
	adminSettings(): Promise<ServerSettingsRecord>;
	adminSetSettings(settings: Partial<ServerSettingsRecord>): Promise<ServerSettingsRecord>;
	requestAccountMove(newAccount: string): Promise<string>;
	finishMoveLink(newAccount: string): Promise<string | null>;
	finishAccountMove(oldAccount: string): Promise<string>;
	bringCommunities(oldAccount: string): Promise<{ moved: number; failed: string[]; refused: number; restart: boolean }>;
	listReadStates(): Promise<ReadState[]>;
	newDeviceLinkSecret(): string;
	requestApproval(secret?: string | null): Promise<void>;
	listSessions(): Promise<SessionRecord[]>;
	revokeSession(id: string): Promise<void>;
	revokeOtherSessions(proof?: string | null): Promise<number>;
	listServices(fid: string): Promise<{ service: string; url: string; primary: boolean }[]>;
	accountMe(): Promise<AccountMe>;
	needsPasskey(): Promise<boolean>;
	passkeyLink(): Promise<string>;
	updateAccount(name: string, email: string, proof?: string | null): Promise<void>;
	loginLink(minutes?: number | null, proof?: string | null): Promise<RawAccessLink>;
	cancelLoginLink(token: string): Promise<void>;
	removePasskey(id: string, proof?: string | null): Promise<void>;
	exportData(proof?: string | null): Promise<Uint8Array>;
	deleteAccount(proof?: string | null): Promise<void>;
	previewSignIn(code: string): Promise<{ client_hint: string | null; expires_in: number }>;
	approveSignIn(code: string, proof?: string | null): Promise<void>;
	denySignIn(code: string): Promise<void>;
	status(): Promise<RawUserStatus>;
	setStatus(status: RawUserStatus): Promise<RawUserStatus>;
	uploadImage(data: Uint8Array, mime: string): Promise<string>;
	uploadPicture(data: Uint8Array, mime: string): Promise<{ id: string; data: Uint8Array }>;
	editProfile(edit: ProfileEdit): Promise<Profile>;
	confirmProfile(values: ShownProfile): Promise<Profile>;
	ownProfileShown(shown: ShownProfile): Promise<{ profile: Profile; not_shown: string[] }>;
	getMember(community: string, fid: string): Promise<RawMember>;
	markRead(channel: string, message: string): Promise<ReadState>;
	getProfile(fid: string): Promise<Profile>;
	downloadActorImage(fid: string, id: string): Promise<Uint8Array>;
	downloadImage(scope: string, id: string): Promise<Uint8Array>;
	usableEmoji(channel: string): Promise<RawEmojiGroup[]>;
	emojiImage(channel: string, id: string, pictures?: EmojiPicture[] | null): Promise<{ bytes: Uint8Array; mime: string } | null>;
	listEmoji(community: string): Promise<RawEmoji[]>;
	createEmoji(community: string, name: string, mime: string, data: Uint8Array): Promise<RawEmoji>;
	renameEmoji(community: string, id: string, name: string): Promise<RawEmoji>;
	deleteEmoji(community: string, id: string): Promise<void>;
	listStickers(community: string): Promise<RawSticker[]>;
	createSticker(community: string, name: string, description: string | null, mime: string, data: Uint8Array): Promise<RawSticker>;
	updateSticker(community: string, id: string, name: string, description: string): Promise<RawSticker>;
	deleteSticker(community: string, id: string): Promise<void>;
	listMessages(channel: string, query: MessageQuery): Promise<MessagePage>;
	approvalStatus(): Promise<'approved' | 'waiting' | 'noRoot'>;
	devicesWaiting(): Promise<SignIn[]>;
	startVerification(session: string): Promise<string>;
	approveDevice(session: string, proof?: string | null): Promise<void>;
	refuseDevice(session: string): Promise<void>;
	startFresh(proof?: string | null): Promise<void>;
	signOut(): Promise<KeyRemoval>;
	signOutDevice(session: string): Promise<KeyRemoval>;
	signOutOthers(proof?: string | null): Promise<OthersSignedOut>;
	approvedThrough(sessions: string[]): Promise<ApprovedDevice[]>;
	reportLost(sessions: string[], keep: string[], proof?: string | null): Promise<LostReport>;
	pendingSignOuts(): Promise<string[]>;
	signedOutBy(): Promise<SignedOutBy | null>;
	replaceBackupKey(proof?: string | null): Promise<LostBackup>;
	takesRevocations(): Promise<boolean>;
	/** Returns the new recovery code. */
	remakeBackup(proof?: string | null): Promise<string>;
	oldVaultWrappers(): Promise<VaultWrapper[]>;
	vaultStatus(): Promise<VaultStatus>;
	approveWithPasskey(provider: PrfProvider): Promise<void>;
	approveWithRecoveryCode(code: string): Promise<void>;
	vaultWrappers(): Promise<VaultWrapper[]>;
	addPasskey(provider: PrfProvider): Promise<VaultWrapper>;
	createRecoveryCode(): Promise<string>;
	removeVaultWrapper(id: string): Promise<void>;
	deleteVault(proof?: string | null): Promise<void>;
	backUpKeys(): Promise<number>;
	restoreWithPasskey(provider: PrfProvider): Promise<{ keys: number; skipped: number }>;
	restoreWithRecoveryCode(code: string): Promise<{ keys: number; skipped: number }>;
	updateCommunity(id: string, name: string | null, description: string | null): Promise<Community>;
	deleteCommunity(id: string): Promise<void>;
	setCommunityFederationPolicy(id: string, mode: string, domains: string[]): Promise<Community>;
	setCommunityIcon(id: string, image: string | null): Promise<Community>;
	setCommunityBanner(id: string, image: string | null): Promise<Community>;
	createChannel(community: string, kind: string, name: string, topic: string | null, parent: string | null): Promise<Channel>;
	updateChannel(id: string, patch: Record<string, unknown>): Promise<Channel>;
	repositionChannels(community: string, placements: { id: string; position: number; parent: string | null }[]): Promise<Channel[]>;
	deleteChannel(id: string): Promise<void>;
	listRoles(community: string): Promise<Role[]>;
	createRole(community: string, name: string): Promise<Role>;
	updateRole(id: string, patch: Record<string, unknown>): Promise<Role>;
	repositionRoles(community: string, positions: [string, number][]): Promise<Role[]>;
	deleteRole(id: string): Promise<void>;
	setMemberRoles(community: string, fid: string, roles: string[]): Promise<Member>;
	kickMember(community: string, fid: string): Promise<void>;
	leaveCommunity(community: string): Promise<void>;
	listBlocks(): Promise<string[]>;
	block(fid: string): Promise<void>;
	unblock(fid: string): Promise<void>;
	approvedElsewhere(): Promise<number>;
	banMember(community: string, fid: string, reason: string | null): Promise<void>;
	timeoutMember(community: string, fid: string, until: number, reason: string | null): Promise<void>;
	reportMessage(channel: string, message: string, reason: string, comment: string | null): Promise<RawReport>;
	reportServer(domain: string, reason: string, comment: string | null): Promise<unknown>;
	/** Reports a message a content rule matched, naming the rule. */
	reportAutomodMatch(channel: string, message: string, rule: string): Promise<RawReport>;
	listReports(community: string): Promise<RawReport[]>;
	resolveReport(id: string, resolved: boolean, note: string | null): Promise<RawReport>;
	auditLog(community: string, before: string | null): Promise<Paged<RawAudit>>;
	setSlowmode(channel: string, seconds: number): Promise<Channel>;
	contentRules(channel: string): Promise<RawContentRules | null>;
	setContentRules(channels: string[], rules: RawContentRules): Promise<void>;
	listWebhooks(community: string): Promise<RawWebhook[]>;
	createWebhook(community: string, channel: string, name: string, avatarUrl: string | null): Promise<RawWebhook & { url: string }>;
	renameWebhook(community: string, id: string, name: string): Promise<RawWebhook>;
	deleteWebhook(community: string, id: string): Promise<void>;
	serverInfoOn(domain: string): Promise<{ community_creation: { local: string; foreign: string; foreign_allow: string[] } }>;
	createCommunityOn(domain: string, name: string): Promise<CommunityView>;
}

export interface RawReport {
	id: string;
	community_id?: string | null;
	channel_id: string;
	reporter: string;
	reason: string;
	status: string;
	comment?: string | null;
	automod_rule?: string | null;
	created_at?: number;
	evidence_view: { message_id: string | null; author: string; text: string } | null;
}
export interface RawAudit {
	id: string;
	actor: string;
	action: string;
	target_id?: string | null;
	changes?: unknown;
	reason?: string | null;
	created_at?: number;
}
export interface RawWebhook {
	id: string;
	community_id: string;
	channel_id: string;
	name: string;
	avatar_url?: string | null;
}
export interface RawRule {
	id: string;
	name: string;
	kind: 'keyword' | 'regex';
	patterns: string[];
	case_sensitive?: boolean;
	actions: ('block' | 'flag')[];
	timeout_seconds?: number | null;
	exempt_roles?: string[];
	[key: string]: unknown;
}
export interface RawContentRules {
	version: number;
	rules: RawRule[];
}
export interface RawOverwrite {
	type: 'role' | 'member';
	id: string;
	allow: string;
	deny: string;
}

/** The module: the classes' static functions and the free functions the app calls. */
export interface WasmDeviceSignIn {
	readonly userCode: string;
	readonly verificationUri: string;
	readonly verificationUriComplete: string;
	readonly expiresIn: number;
	/** Seconds between polls. */
	readonly interval: number;
	poll(): Promise<WasmSignedIn | undefined>;
}

export interface HarmonyWasm {
	/** The core's Markdown parser (spec §2.9.6) as JSON: see `MdBlock`. */
	parseMarkdown(text: string): string;
	/** The text without formatting; `names`: display names by fid for `<@fid>`. */
	markdownPlainText(text: string, names?: Record<string, string>): string;
	/** The name of the first content rule (`rulesJson`) that refuses `text` from a sender with `roles`. */
	blockingRule(rulesJson: string, text: string, roles: string[]): string | undefined;
	/** The name of the first content rule that files a report on `text`. */
	flaggingRule(rulesJson: string, text: string): string | undefined;
	DeviceSignIn: {
		start(serverUrl: string, clientHint?: string | null): Promise<WasmDeviceSignIn>;
	};
	oneTimeLink(serverUrl: string, input: string): string;
	qrCode(text: string): { size: number; modules: Uint8Array } | null;
	exportFileName(fid: string): string;
	Login: {
		start(serverUrl: string, redirectUri: string, clientHint?: string | null): WasmLogin;
		restore(saved: string): WasmLogin;
	};
	StepUp: {
		start(session: WasmSession, nonce: string, redirectUri: string): Promise<WasmStepUp>;
		restore(saved: string): WasmStepUp;
	};
	WebKeyStore: {
		open(database?: string | null): Promise<WasmKeyStore>;
	};
	ChatClient: {
		start(store: WasmKeyStore, session: WasmSession, onEvent: (event: ChatEvent) => void, status?: string): Promise<WasmChat>;
	};
	webAuthnPrfProvider(options?: { rpId?: string; rpName?: string; userName?: string; userDisplayName?: string }): PrfProvider;
}
