// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { FileLimit } from '../logic/files';
import type { Lookup } from '../logic/write';
import type { StuckTrace } from '../logic/rescue';
import type { TakeState, Unsent } from './owner';
import type { Restored } from '../logic/backup';
import type { UserStatus } from '../logic/status';
import type { VoiceEngine } from '../voice/types';
import type { PushTarget } from '../logic/push';
import type {
	AccessLink,
	AccountInfo,
	FederationPolicy,
	ServerInfo,
	ServerList,
	AdminCommunity,
	AdminCommunityList,
	OperatorReport,
	OperatorReportDetail,
	OperatorReportList,
	Approval,
	Attachment,
	AuthStatus,
	BackupStatus,
	BackupWrapper,
	KeyRemoval,
	LostBackup,
	LostReport,
	SignedOutBy,
	ApprovedDevice,
	BackendEvent,
	Category,
	CustomEmoji,
	EmojiGroup,
	Expressions,
	MdBlock,
	AuditPage,
	ChannelPerms,
	CreationCheck,
	MemberAction,
	ModPerms,
	Overwrite,
	Placement,
	ReportAction,
	ReportItem,
	RoleInfo,
	RolePatch,
	RoleSet,
	RuleSpec,
	WebhookInfo,
	Sticker,
	Channel,
	Community,
	DirectConversation,
	DmInvite,
	DmPrivacy,
	DmRequest,
	RequestText,
	NotifSettings,
	RailEntry,
	ReadReceipt,
	ReceiptSettings,
	Id,
	InvitePreview,
	Member,
	Message,
	MessagePage,
	PictureRef,
	OwnProfile,
	ProfileFields,
	ProfileScope,
	ProfileView,
	QrModules,
	AdminLinkInfo,
	MemberList,
	AdminSettings,
	AdminUser,
	AdminUserDetail,
	BotCreated,
	BotInfo,
	CommandUse,
	KeyCreated,
	PersonaInfo,
	SecurityInfo,
	SignupLinkInfo,
	SignInCode,
	SignInRequest,
	ParticipantChange,
	Pin,
	ThreadEdit,
	ThreadInfo,
	NewMessage,
	BotCommand,
	Presence,
	ReadState,
	Role,
	Session,
	SignInNotice,
	User,
	UnavailableHost,
	Held
} from './types';

export type Unsubscribe = () => void;

/** What bringing the communities of a moved account did. */
export interface Brought {
	/** Communities that came along. */
	moved: number;
	/** Servers that could not be asked or refused. */
	failed: string[];
	/** Communities whose federation policy shuts this account's server out. */
	refused: number;
	/** The move has to be started again at the old account. */
	restart: boolean;
}

/**
 * Everything the UI needs from a server. The real implementation talks
 * polyproto and the Harmony chat extension; `MockBackend` is an in-memory
 * stand-in. The UI never touches encryption, so none of it appears here.
 */
export interface Backend {
	// One tab of a browser runs the client
	/** Tells the listener whether another tab has the client, so this one waits. */
	watchTab(listener: (elsewhere: boolean) => void): void;
	/** "Use it here": takes the client over from the other tab; `anyway` after being told what is
	 * unsent there. */
	useHere(anyway?: boolean): void;
	/** Not after all: the other tab goes on. */
	cancelUse(): void;
	/** Tells the listener where "Use it here" is. */
	watchTake(listener: (state: TakeState) => void): void;
	/** Tells the listener that the client has stopped answering. It says whether it did something
	 * about it (`reload`); if not, it is told again. */
	watchStuck(listener: (trace: StuckTrace) => boolean): void;
	/** Loads the page again. */
	reload(): void;
	/** Says what a hand-over would lose in this tab. */
	onUnsent(provider: () => Unsent | undefined): void;

	// Auth
	getAuthStatus(): Promise<AuthStatus>;
	/** Starts the OIDC login; the browser leaves the page. */
	startLogin(returnTo?: string): Promise<void>;
	/**
	 * Finishes the sign-in from the URL the browser came back to (`/auth/callback`) and
	 * enrols this device. Returns the path the user started from, if any.
	 */
	completeLogin(callbackUrl: string): Promise<string | undefined>;
	/** Whether the URL the browser came back to confirms a sensitive action, not a sign-in. */
	isConfirmation(callbackUrl: string): boolean;
	/** Keeps a confirmation that came back to a window nobody waited in, for the same action
	 * chosen again. `false` if it was not started here; throws if it was refused. */
	keepConfirmation(callbackUrl: string): boolean;
	/** Where the started sign-in was to return to, while it has not worked. */
	pendingReturn(): string | undefined;
	/** Signs out this device: its keys go from this browser at once, then the server takes its key
	 * away, which has some seconds. `first` runs before that, while the session still works.
	 * Returns what became of this device's own key, if the server was reached. */
	logout(first?: () => Promise<void>): Promise<KeyRemoval | undefined>;
	/** Loads the page anew after a sign-out, saying `note` there. Not in the mock. */
	leavePage?(note: string): void;
	/** What the page before this one left to say, once. */
	takeNote?(): string | null;
	/** Who signed this device out, if a statement says so. */
	signedOutBy(): Promise<SignedOutBy | null>;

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
	restoreWithPasskey(): Promise<Restored>;
	restoreWithRecoveryCode(code: string): Promise<Restored>;

	// Communities
	/** The communities of the home server and of the other servers that answer. */
	listCommunities(): Promise<Community[]>;
	/** The other servers that did not answer; ask after `listCommunities`. */
	unavailableHosts(): Promise<UnavailableHost[]>;
	createCommunity(name: string): Promise<Community>;
	listChannels(communityId: Id): Promise<{ categories: Category[]; channels: Channel[]; voice?: Channel[] }>;
	createChannel(communityId: Id, name: string, categoryId: Id | null, opts?: { kind?: 'text' | 'announcement' | 'forum' | 'voice'; topic?: string }): Promise<Channel>;
	/** `mentionEveryone`: whether this account may mention `@everyone` and every role there; `perms`: what
	 * the caller may do here (desktop `ModPerms`). */
	listMembers(communityId: Id): Promise<MemberList>;
	/** Who can read the channel: the people in its encryption group now, this account included.
	 * `null` if that is not known. */
	channelReaders(channelId: Id): Promise<Id[] | null>;

	// Community management (desktop view/dialog/community.rs, chanlayout.rs, chanperms.rs, roles.rs, moderation.rs)
	/** Where a community may be created: `null` is the home server. */
	creationCheck(host: string | null): Promise<CreationCheck>;
	createCommunityOn(name: string, host: string | null): Promise<Community>;
	updateCommunity(communityId: Id, name: string, description: string): Promise<void>;
	setCommunityIcon(communityId: Id, file: File): Promise<void>;
	setCommunityBanner(communityId: Id, file: File): Promise<void>;
	deleteCommunity(communityId: Id): Promise<void>;
	createCategory(communityId: Id, name: string): Promise<Category>;
	/** Renames a channel or category. */
	renameChannel(id: Id, name: string): Promise<void>;
	deleteChannel(id: Id): Promise<void>;
	setChannelLayout(communityId: Id, placements: Placement[]): Promise<void>;
	/** Orders the voice channels, which keep their categories. */
	setVoiceOrder(communityId: Id, ids: Id[]): Promise<void>;
	channelPerms(communityId: Id, id: Id): Promise<ChannelPerms>;
	setChannelPerms(id: Id, patch: { overwrites?: Overwrite[]; inherit?: boolean }): Promise<void>;
	roles(communityId: Id): Promise<RoleSet>;
	createRole(communityId: Id, name: string): Promise<Id>;
	saveRole(communityId: Id, role: Id, patch: RolePatch): Promise<void>;
	deleteRole(communityId: Id, role: Id): Promise<void>;
	moveRoles(communityId: Id, positions: [Id, number][]): Promise<void>;
	setMemberRoles(communityId: Id, user: Id, roles: Id[]): Promise<void>;
	reportMessage(channelId: Id, messageId: Id, reason: string, comment: string): Promise<void>;
	auditLog(communityId: Id, before?: string): Promise<AuditPage>;
	listReports(communityId: Id): Promise<ReportItem[]>;
	actOnReport(report: ReportItem, action: ReportAction): Promise<void>;
	moderateMember(communityId: Id, user: Id, action: MemberAction, reason?: string): Promise<void>;
	setSlowmode(channelId: Id, seconds: number): Promise<void>;
	contentRules(communityId: Id): Promise<RuleSpec[]>;
	setContentRules(communityId: Id, rules: RuleSpec[]): Promise<void>;
	listWebhooks(communityId: Id): Promise<WebhookInfo[]>;
	createWebhook(communityId: Id, channelId: Id, name: string, avatarUrl?: string): Promise<{ webhook: WebhookInfo; url: string }>;
	renameWebhook(communityId: Id, id: Id, name: string): Promise<WebhookInfo>;
	deleteWebhook(communityId: Id, id: Id): Promise<void>;
	/** The core's Markdown parser for message text and bios (spec §2.9.6). Never HTML. */
	parseMarkdown(text: string): MdBlock[];
	/** The text of a message without formatting; `names` are the display names of mentioned people by id. */
	plainText(text: string, names: Record<Id, string>): string;
	/** The custom emoji and stickers of a community. Their pictures: `loadPicture({community, expression})`. */
	listExpressions(communityId: Id): Promise<Expressions>;
	/** The emoji that can be chosen in a conversation, by community, its own first. */
	usableEmoji(conversationId: Id): Promise<EmojiGroup[]>;
	/** Adds an emoji (needs MANAGE_EXPRESSIONS); the picture is public. */
	createEmoji(communityId: Id, name: string, file: File): Promise<CustomEmoji>;
	renameEmoji(communityId: Id, id: Id, name: string): Promise<void>;
	deleteEmoji(communityId: Id, id: Id): Promise<void>;
	createSticker(communityId: Id, name: string, description: string, file: File): Promise<Sticker>;
	updateSticker(communityId: Id, id: Id, name: string, description: string): Promise<void>;
	deleteSticker(communityId: Id, id: Id): Promise<void>;
	/** The slash commands of the bots in a community. */
	listCommands(communityId: Id): Promise<BotCommand[]>;
	/** Looks at a community (or none): the server then sends who of its members is online. */
	focus(communityId: Id | null): Promise<void>;
	createInvite(communityId: Id): Promise<string>;
	/** The link that opens an invite: on the community's own server (not necessarily this one). */
	inviteLink(communityId: Id, code: string): string;
	/** `host`: the server of the invite, when it is not the home server. */
	/** `null` for an invite that does not work; rejects when its server does not answer. */
	getInvite(code: string, host?: string | null): Promise<InvitePreview | null>;
	acceptInvite(code: string, host?: string | null): Promise<Community>;
	/** Accepts a personal invite link: the chat with the person who made it (`host`: their server, when not the home one). */
	acceptDmInvite(code: string, host?: string | null): Promise<DirectConversation>;

	// Direct conversations
	listDirectConversations(): Promise<{ conversations: DirectConversation[]; users: User[] }>;
	/** The DM with these people; with one person nobody has a DM with yet, a draft (`draft: true`). */
	openDirectConversation(userIds: Id[], name?: string): Promise<DirectConversation>;
	/** Whether there is an account at this address, or its server does not answer. */
	lookupAccount(userId: Id): Promise<Lookup>;
	/** Sends the first message of a draft: the DM starts, as a message request if they do not know the user. */
	/** `persona`: the persona the DM is started as; it is carried from the first moment, not set afterwards. */
	sendFirstMessage(to: Id, content: string, persona?: string | null): Promise<DirectConversation>;
	/** The message requests (harmony-chat §3.3.1). */
	/** Sends somebody of a group who has not accepted the message request again. */
	askAgain(conversationId: Id, userId: Id): Promise<void>;
	listDmRequests(): Promise<DmRequest[]>;
	/** Accepts a request: the conversation opens. */
	acceptDmRequest(id: Id): Promise<DirectConversation>;
	/** Ignores a request, or stops ignoring it. */
	ignoreDmRequest(id: Id, ignored: boolean): Promise<void>;
	/** Blocks the sender of a request; with \`report\` the sender is reported too. */
	blockDmRequest(id: Id, report: boolean): Promise<void>;
	leaveCommunity(communityId: Id): Promise<void>;
	/** The people this account blocked. */
	listBlocks(): Promise<Id[]>;
	block(userId: Id): Promise<void>;
	unblock(userId: Id): Promise<void>;
	/** How many other devices are signed in and approved. */
	otherApprovedDevices(): Promise<number>;
	/** Who may message the user without a request (harmony-chat §5.6). */
	dmPrivacy(): Promise<DmPrivacy>;
	setDmFrom(value: string): Promise<DmPrivacy>;
	/** Allows or forbids DMs from the members of a community (null: the default). */
	setCommunityDms(communityId: Id, allow: boolean | null): Promise<DmPrivacy>;
	/** Personal invite links. */
	createDmInvite(): Promise<DmInvite>;
	listDmInvites(): Promise<DmInvite[]>;
	revokeDmInvite(code: string): Promise<void>;

	// Read receipts (harmony-chat §2.10.1)
	loadReadReceipts(channelId: Id): Promise<ReadReceipt[]>;
	receiptSettings(): Promise<ReceiptSettings>;
	setReceipts(send: boolean): Promise<void>;
	/** Overrides the sharing in one DM; null follows the setting. */
	setDmReceipts(channelId: Id, send: boolean | null): Promise<void>;

	// Notification settings (harmony-chat §2.21.3)
	loadNotificationSettings(): Promise<NotifSettings>;
	/** A missing field of \`update\` stays, null clears it. */
	setNotifications(scope: 'community' | 'channel', id: Id, update: { level?: 'all' | 'mentions' | 'none' | null; muted_until?: number | null }): Promise<{ level: 'all' | 'mentions' | 'none' | null; mutedUntil: number | null }>;

	// Web Push of this device at the home server (harmony-chat §2.21, §5.20)
	/** The VAPID key of the home server, or of the server that keeps community or DM \`anchor\`. */
	pushVapidKey(anchor?: string): Promise<Uint8Array>;
	/** Keys in base64url, as the browser's \`PushSubscription.toJSON()\` has them; at the home server or that of \`anchor\`. */
	pushRegister(sub: { endpoint: string; p256dh: string; auth: string }, anchor?: string): Promise<{ id: string }>;
	/** The servers other than home where this account wants pushes (not muted). */
	pushTargets(): Promise<PushTarget[]>;
	pushList(): Promise<{ id: string; endpoint: string }[]>;
	pushRemove(id: string): Promise<void>;

	// Server rail and pinned channels (harmony-chat §5.2)
	loadRail(): Promise<RailEntry[]>;
	saveRail(entries: RailEntry[]): Promise<void>;
	loadPinnedChannels(): Promise<Record<Id, Id[]>>;
	savePinnedChannels(communityId: Id, channels: Id[]): Promise<void>;

	// Messages
	/** A page of history: older than `before`, or around `around` (the message in the middle). */
	getMessages(conversationId: Id, opts: { before?: Id; around?: Id; limit: number }): Promise<MessagePage>;
	sendMessage(conversationId: Id, message: NewMessage): Promise<Message>;
	editMessage(conversationId: Id, messageId: Id, content: string): Promise<Id[]>;
	deleteMessage(conversationId: Id, messageId: Id): Promise<void>;
	/** Adds this account's reaction, or takes it back. `tag` is that of a reaction there already,
	 * whose emoji this account need not have. Returns the ids of the emoji that went without their
	 * picture, as `editMessage` does. */
	setReaction(conversationId: Id, messageId: Id, emoji: string, on: boolean, tag?: string): Promise<Id[]>;
	/** Who reacted with the reaction `tag` (desktop `reaction_users`). */
	reactionUsers(conversationId: Id, messageId: Id, tag: string): Promise<Id[]>;
	/** The largest file for a message of the conversation, by the server that hosts it. Ask for
	 * every file: a changed setting arrives when the server is reached again. */
	fileLimit(conversationId: Id): FileLimit;
	/** Uploads a file for a message of the conversation; send the result with the message. */
	uploadAttachment(conversationId: Id, file: File): Promise<Attachment>;
	/** The decrypted file. */
	/** From the server that hosts the conversation the message is in. */
	downloadAttachment(conversationId: Id, attachment: Attachment): Promise<Blob>;
	// Threads, forums and announcements (harmony-chat §2.18). The messages of a thread are read
	// and written with `getMessages`, `sendMessage`, `editMessage`, ... on the thread's id.
	/** A page of a channel's threads, newest activity first (archived ones included); `before` is
	 * the last activity of the oldest one known. */
	threads(channelId: Id, before?: number): Promise<ThreadInfo[]>;
	/** Starts a thread from a message of the channel. */
	startThread(channelId: Id, messageId: Id, name: string): Promise<ThreadInfo>;
	/** Posts to a forum channel: the title and the first message. */
	createForumPost(channelId: Id, title: string, message: NewMessage): Promise<ThreadInfo>;
	updateThread(channelId: Id, threadId: Id, edit: ThreadEdit): Promise<ThreadInfo>;
	deleteThread(channelId: Id, threadId: Id): Promise<void>;
	/** How the people of a group DM changed, the oldest first. */
	participantChanges(conversationId: Id): Promise<ParticipantChange[]>;
	/** The texts of accepted message requests whose messages cannot be read yet. */
	requestTexts(conversationId: Id): Promise<RequestText[]>;
	/** Why nothing can be sent in the chat, if so. */
	held(conversationId: Id): Promise<Held | null>;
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

	// Sessions, security and the account (desktop Settings: Sessions, Security, Account)
	listSessions(): Promise<Session[]>;
	/** Signs out a device the user still has. */
	signOutDevice(session: Session): Promise<KeyRemoval>;
	/** Signs out every other device. A sensitive action (step-up popup). */
	signOutOthers(): Promise<{ count: number; key: KeyRemoval }>;
	/** The sessions that are signed out but whose keys still count. */
	pendingSignOuts(): Promise<Id[]>;
	/** The devices that were approved through these ones. */
	approvedThrough(sessions: Id[]): Promise<ApprovedDevice[]>;
	/** Signs out lost devices; whatever was approved through them and is not in `keep` goes too.
	 * A sensitive action (step-up popup). */
	reportLost(lost: Id[], keep: Id[]): Promise<LostReport>;
	/** A new key for the backup (a sensitive action); the old one stays readable. */
	replaceBackupKey(): Promise<LostBackup>;
	/** Whether the server can take a key away; where it cannot, a new backup key helps nothing. */
	takesRevocations(): Promise<boolean>;
	/** Makes a new backup whose key is the only one that counts; returns its recovery code, shown
	 * once (a sensitive action). Fails where the server cannot take the old key away
	 * (`takesRevocations`). */
	remakeBackup(): Promise<string>;
	/** What opens the replaced backups. */
	oldBackupWrappers(): Promise<BackupWrapper[]>;
	securityInfo(): Promise<SecurityInfo>;
	accountInfo(): Promise<AccountInfo>;
	/** Whether the server requires a passkey and the account has none; `false` with an older server. */
	needsPasskey(): Promise<boolean>;
	/** Changes the display name and email at the identity provider. */
	updateAccount(name: string, email: string): Promise<void>;
	/** A one-time code and link for a new device (valid 15 minutes). */
	newDeviceLink(): Promise<AccessLink>;
	/** Uses the code up so that it cannot be used any more. */
	cancelNewDeviceLink(code: string): Promise<void>;
	/** Removes a passkey (a sensitive action). */
	removePasskey(id: Id): Promise<void>;
	/** Where passkeys are added and renamed at the identity provider. At once, so that a tab for
	 * it can be opened within the click. */
	managePasskeysLink(): string;
	/** A one-time link that signs in at the identity provider, to add a first passkey. It is a way
	 * into the account: open it at once, and do not keep or show it. Refused once there is one. */
	passkeyLink(): Promise<string>;
	/** The archive of the account's data (a sensitive action), and the file name to save it as. */
	exportMyData(): Promise<{ name: string; blob: Blob }>;
	/** Deletes the account (a sensitive action). */
	deleteMyAccount(): Promise<void>;
	/** What the code another device shows would approve. */
	previewSignIn(code: string): Promise<SignInRequest>;
	/** Approves that device (a sensitive action). */
	approveSignIn(code: string): Promise<void>;
	denySignIn(code: string): Promise<void>;
	/** The QR code of `text`; `null` if it does not fit one. */
	qrCode(text: string): QrModules | null;

	// Sign-in without the redirect (device not signed in yet)
	/** Asks for the codes another device approves. */
	startDeviceSignIn(): Promise<SignInCode>;
	/** Waits until the device was approved, then signs in. Rejects when refused, expired or
	 * cancelled. */
	finishDeviceSignIn(): Promise<void>;
	cancelDeviceSignIn(): void;
	/** Opens the one-time login link (or code) from another device in a new tab. */
	openSignInCode(input: string): Promise<void>;

	/** Moving the account (desktop `start_account_move`). The old account's side: saves the data (a sensitive
	 * action; `archive` is the file to download) and asks for a redirect to `newAccount`; `message` tells the user. */
	startAccountMove(newAccount: string): Promise<{ active: boolean; archive: { name: string; blob: Blob } }>;
	/** The new account's side: confirms the redirect from `oldAccount`; tells the user what happened. */
	finishAccountMove(oldAccount: string): Promise<{ active: boolean }>;
	/** After a confirmed move: the communities and roles of `oldAccount` come to this one. Calling
	 * it again tries what failed. */
	bringCommunities(oldAccount: string): Promise<Brought>;
	/** Where `newAccount` finishes a move from this one, in its server's web app; `null` if that server cannot be looked up. */
	finishMoveLink(newAccount: string): Promise<string | null>;

	// Bots (desktop `view_automation.rs`); keys and deleting are sensitive actions (step-up popup)
	bots(): Promise<BotInfo[]>;
	createBot(username: string, name: string): Promise<BotCreated>;
	deleteBot(id: Id): Promise<void>;
	addBotKey(id: Id, name: string): Promise<KeyCreated>;
	deleteBotKey(id: Id, key: Id): Promise<void>;
	/** Sends a command the way a bot expects it (a command invocation, with its text as a fallback). */
	sendCommand(conversationId: Id, command: CommandUse): Promise<void>;

	// Server administration (administrators only); the sensitive ones go through the step-up popup
	adminUsers(search: string): Promise<AdminUser[]>;
	adminUser(id: Id): Promise<AdminUserDetail>;
	adminCreateUser(username: string, email: string, name: string): Promise<AdminUser>;
	adminUpdateUser(id: Id, name: string, email: string): Promise<AdminUser>;
	adminSetDisabled(id: Id, disabled: boolean): Promise<AdminUser>;
	adminSetAdmin(id: Id, admin: boolean): Promise<AdminUser>;
	adminDeleteUser(id: Id): Promise<void>;
	adminLoginLink(id: Id): Promise<AccessLink>;
	adminRemovePasskey(id: Id, passkey: Id): Promise<void>;
	/** One session of the user, or all of them (`null`). */
	adminRevokeSessions(id: Id, session: Id | null): Promise<void>;
	adminSignupLinks(): Promise<SignupLinkInfo[]>;
	adminCreateSignupLink(hours: number, uses: number): Promise<SignupLinkInfo>;
	adminDeleteSignupLink(id: Id): Promise<void>;
	adminSettings(): Promise<AdminSettings>;
	adminSetSettings(settings: AdminSettings): Promise<AdminSettings>;
	adminServers(search: string, page: number): Promise<ServerList>;
	/** Blocks a server, or changes its block; a sensitive action, as is unblocking. */
	adminBlockServer(domain: string, subdomains: boolean, note: string): Promise<ServerInfo>;
	adminUnblockServer(domain: string): Promise<void>;
	/** The report inbox; `closed` is the resolved and the dismissed ones. */
	adminReports(status: 'open' | 'closed', page: number): Promise<OperatorReportList>;
	adminReport(kind: OperatorReport['kind'], id: string): Promise<OperatorReportDetail>;
	adminSetReportStatus(kind: OperatorReport['kind'], id: string, status: OperatorReport['status']): Promise<OperatorReportDetail>;
	adminCommunities(search: string, page: number): Promise<AdminCommunityList>;
	/** Closing, opening and deleting a community are sensitive actions; only a closed one is deleted. */
	adminCloseCommunity(id: Id, note: string): Promise<AdminCommunity>;
	adminOpenCommunity(id: Id): Promise<void>;
	adminDeleteCommunity(id: Id): Promise<void>;
	/** Tells the administrator of one's own server about another one. */
	reportServer(domain: string, reason: string, comment: string): Promise<void>;
	/** Which servers may take part in a community, as its server has it now. */
	federationPolicy(communityId: Id): Promise<FederationPolicy>;
	setFederationPolicy(communityId: Id, policy: FederationPolicy): Promise<void>;
	/** The login links administrators made for this account. */
	adminLoginLinks(): Promise<AdminLinkInfo[]>;

	// Personas (desktop `view/dialog/persona.rs`)
	personas(): Promise<PersonaInfo[]>;
	/** Makes a persona; returns its secret, which is shown once. */
	createPersona(pid: string, displayName: string): Promise<string>;
	/** Deletes a persona; the places that show it show the account again. */
	deletePersona(pid: string): Promise<void>;
	/** Re-issues the persona certificates that are half spent (they last 14 days). */
	renewPersonas(): Promise<void>;
	editPersona(pid: string, displayName: string, bio: string): Promise<void>;
	setPersonaPicture(pid: string, banner: boolean, file: File): Promise<void>;
	/** Presents persona `pid` in a community (`null`: the account). */
	setCommunityPersona(communityId: Id, pid: string | null): Promise<void>;
	setDmPersona(conversationId: Id, pid: string | null): Promise<void>;
	/** Joins with an invite and presents `persona` there. */
	joinInviteAs(code: string, persona: string | null, host?: string | null): Promise<Community>;
	createCommunityAs(name: string, host: string | null, persona: string | null): Promise<Community>;
	openDirectConversationAs(userIds: Id[], persona: string | null, name?: string): Promise<DirectConversation>;

	// Profiles and status
	profileOf(user: Id, scope: ProfileScope): Promise<ProfileView>;
	/** The display name of an account's profile (its provider's server, also a remote one), or
	 * `null` when it has none or cannot be asked. Asked once per person. */
	displayNameOf(user: Id): Promise<string | null>;
	myProfile(): Promise<OwnProfile>;
	/** Uploads a picture and returns it as it is served: show that before it is used. */
	uploadProfilePicture(file: File): Promise<{ id: string; picture: Blob }>;
	/** Changes and signs the own profile; `''` clears a field, one left out stays. Fails with
	 * `status` 409 when another device signed a newer one. */
	saveProfile(values: Partial<ProfileFields>): Promise<OwnProfile>;
	/** The user says that these, `OwnProfile.toConfirm` as shown, are right. */
	confirmProfile(values: Partial<ProfileFields>): Promise<OwnProfile>;
	/** Which of the own values the user has on the screen. */
	ownProfileShown(shown: Partial<ProfileFields>): Promise<OwnProfile>;
	loadStatus(): Promise<UserStatus>;
	setStatus(status: UserStatus): Promise<UserStatus>;

	/** Voice (harmony-voice): the engine of a browser build with the client library; absent in the mock. */
	voice?(): VoiceEngine | undefined;

	// Live updates
	subscribe(listener: (event: BackendEvent) => void): Unsubscribe;
}
