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

export interface ChatReaction {
	tag: string;
	emoji: string | null;
	count: number;
	me: boolean;
}

export interface ReadState {
	channel_id: string;
	last_read_id: string | null;
	mention_count: number;
}

export interface Pin {
	pinned_by: string;
	pinned_at: number;
	message: ChatMessage;
}

export interface Profile {
	fid: string;
	display_name: string | null;
	avatar: string | null;
	bot: boolean;
	bio: string | null;
	banner: string | null;
	created_at: number | null;
}

export interface ChatMessageBody {
	text: string;
	format: string;
	reply_to: string | null;
	silent: boolean;
	verification: string;
	attachments: AttachmentRef[];
}

/** `state` `ready` has `body`; `pending` may become readable (a `messageDecrypted` event);
 * `rejected` must not be shown. */
export interface ChatMessage {
	id: string;
	channel_id: string;
	author: string;
	session_id: string;
	created_at: number;
	edited: boolean;
	thread_id: string | null;
	reactions?: ChatReaction[];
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
	name: string;
	owner?: string | null;
	icon?: string | null;
	banner?: string | null;
}

export interface Channel {
	id: string;
	type: string;
	community_id?: string | null;
	name?: string | null;
	topic?: string | null;
	parent_id?: string | null;
	position?: number;
	recipients?: string[] | null;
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

export interface VaultStatus {
	exists: boolean;
	this_device_holds_key: boolean;
	has_recovery_code: boolean;
	has_passkey: boolean;
	record_count: number;
}

export interface VaultWrapper {
	id: string;
	kind: 'prf' | 'recovery';
	credential_id?: string;
	rp_id?: string;
	created_at: number;
}

export type ChatEvent =
	| { type: 'connected'; resumed: boolean }
	| { type: 'disconnected'; reason: string }
	| { type: 'closed'; reason: string }
	| { type: 'messageCreated' | 'messageDecrypted'; message: ChatMessage }
	| { type: 'messageUpdated'; channel_id: string; message_id: string; body: ChatMessageBody | null }
	| { type: 'messageDeleted'; channel_id: string; id: string }
	| { type: 'communityCreated'; community: CommunityView }
	| { type: 'communityUpdated'; community: Community }
	| { type: 'communityRemoved'; community_id: string; reason: string }
	| { type: 'channelCreated' | 'channelUpdated' | 'dmCreated' | 'dmUpdated'; channel: Channel }
	| { type: 'channelDeleted'; id: string; community_id: string }
	| { type: 'dmRemoved'; id: string; reason: string }
	| { type: 'memberJoined'; member: Member }
	| { type: 'memberRemoved'; community_id: string; fid: string }
	| { type: 'reactionAdded'; channel_id: string; message_id: string; tag: string; emoji: string | null; fid: string; count: number }
	| { type: 'reactionRemoved'; channel_id: string; message_id: string; tag: string; fid: string; count: number }
	| { type: 'typing'; channel_id: string; fid: string; until: number }
	| { type: 'presence'; fid: string; status: string }
	| { type: 'pinsChanged'; channel_id: string }
	| { type: 'ready'; presences: { fid: string; status: string }[] }
	| { type: 'readStateUpdated'; state: ReadState }
	| { type: 'keysUpdated' }
	| { type: 'approvalNeeded' }
	| { type: 'deviceApproved'; session_id: string }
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
	finish(callbackUrl: string): string;
	matchesState(query: string): boolean;
}

export interface WasmKeyStore {
	load(name: string): Promise<WasmSession | undefined>;
	save(name: string, session: WasmSession): Promise<void>;
	remove(name: string): Promise<void>;
}

/** Errors a `ChatClient` promise rejects with carry a `name` where the app reacts to them. */
export type ChatErrorName =
	| 'StepUpRequired'
	| 'NoVault'
	| 'VaultKeyWrong'
	| 'VaultLocked'
	| 'NoPasskey'
	| 'PrfUnavailable';

export interface WasmChat {
	readonly fid: string;
	readonly sessionId: string;
	close(): void;
	logout(): Promise<void>;
	listCommunities(): Promise<Community[]>;
	getCommunity(id: string): Promise<CommunityView>;
	createCommunity(name: string): Promise<CommunityView>;
	createInvite(community: string, invite?: unknown): Promise<{ code: string }>;
	acceptInvite(code: string): Promise<Record<string, unknown>>;
	listMembers(community: string, after?: string | null): Promise<Paged<Member>>;
	listDms(): Promise<Channel[]>;
	createDm(recipients: string[]): Promise<Channel>;
	listDmRequests(): Promise<DmRequest[]>;
	acceptDmRequest(request: string): Promise<Channel>;
	sendMessage(
		channel: string,
		draft: { text?: string; reply_to?: string | null; attachments?: AttachmentRef[]; mentions?: { users: string[]; roles: string[]; everyone: boolean } }
	): Promise<ChatMessage>;
	editMessage(channel: string, message: string, text: string): Promise<void>;
	deleteMessage(channel: string, message: string): Promise<void>;
	addReaction(channel: string, message: string, emoji: string): Promise<void>;
	removeReaction(channel: string, message: string, emoji: string): Promise<void>;
	listReactors(channel: string, message: string, tag: string): Promise<string[]>;
	uploadAttachment(channel: string, name: string, mime: string, data: Uint8Array): Promise<AttachmentRef>;
	downloadAttachment(attachment: AttachmentRef): Promise<Uint8Array>;
	listPins(channel: string): Promise<Pin[]>;
	pinMessage(channel: string, message: string): Promise<void>;
	unpinMessage(channel: string, message: string): Promise<void>;
	sendTyping(channel: string): Promise<void>;
	setPresence(status: string): Promise<void>;
	focus(community: string | null): Promise<void>;
	listCommands(community: string): Promise<BotCommands[]>;
	listReadStates(): Promise<ReadState[]>;
	markRead(channel: string, message: string): Promise<ReadState>;
	getProfile(fid: string): Promise<Profile>;
	downloadActorImage(fid: string, id: string): Promise<Uint8Array>;
	downloadImage(scope: string, id: string): Promise<Uint8Array>;
	listMessages(channel: string, query: MessageQuery): Promise<MessagePage>;
	approvalStatus(): Promise<'approved' | 'waiting' | 'noRoot'>;
	devicesWaiting(): Promise<SignIn[]>;
	startVerification(session: string): Promise<string>;
	approveDevice(session: string, proof?: string | null): Promise<void>;
	refuseDevice(session: string): Promise<void>;
	startFresh(proof?: string | null): Promise<void>;
	vaultStatus(): Promise<VaultStatus>;
	approveWithPasskey(provider: PrfProvider): Promise<void>;
	approveWithRecoveryCode(code: string): Promise<void>;
	vaultWrappers(): Promise<VaultWrapper[]>;
	addPasskey(provider: PrfProvider): Promise<VaultWrapper>;
	createRecoveryCode(): Promise<string>;
	removeVaultWrapper(id: string): Promise<void>;
	deleteVault(proof?: string | null): Promise<void>;
	backUpKeys(): Promise<number>;
	restoreWithPasskey(provider: PrfProvider): Promise<number>;
	restoreWithRecoveryCode(code: string): Promise<number>;
}

/** The module: the classes' static functions and the free functions the app calls. */
export interface HarmonyWasm {
	Login: {
		start(serverUrl: string, redirectUri: string, clientHint?: string | null): WasmLogin;
		restore(saved: string): WasmLogin;
	};
	StepUp: {
		start(session: WasmSession, nonce: string, redirectUri: string): Promise<WasmStepUp>;
	};
	WebKeyStore: {
		open(database?: string | null): Promise<WasmKeyStore>;
	};
	ChatClient: {
		start(store: WasmKeyStore, session: WasmSession, onEvent: (event: ChatEvent) => void): Promise<WasmChat>;
	};
	webAuthnPrfProvider(options?: { rpId?: string; rpName?: string; userName?: string; userDisplayName?: string }): PrfProvider;
}
