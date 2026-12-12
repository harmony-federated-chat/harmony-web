// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Backend, Unsubscribe } from './backend';
import type {
	Approval,
	Attachment,
	AuthStatus,
	BackendEvent,
	BackupStatus,
	BackupWrapper,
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
	BotCommand,
	NewMessage,
	PictureRef,
	Pin,
	Presence,
	ReadState,
	Role,
	Session,
	SignInNotice,
	User
} from './types';
import type * as W from './wasm-api';
import {
	toCommunity,
	toDm,
	toDmRequest,
	isText,
	toEvents,
	toMembers,
	mayMentionEveryone,
	toMessage,
	toPin,
	toReadStates,
	toSignIn,
	toStructure,
	userOf
} from './wasm-map';

/** What the backend needs of the browser, so a test can stand in for it. */
export interface BrowserEnv {
	/** The server's origin: the app is served by the home server. */
	origin: string;
	/** Keeps the started sign-in while the browser is at the identity provider
	 * (`sessionStorage`). */
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
	/** Leaves the page for `url`. */
	navigate(url: string): void;
	/** Opens `url` in a popup and resolves with the URL it came back to (`/auth/callback`). */
	confirmInPopup(url: string): Promise<string>;
	fetch: typeof fetch;
}

const LOGIN_KEY = 'harmony.login';
const RETURN_KEY = 'harmony.returnTo';
/** The name of the session in the key store; one account per browser profile for now. */
const SESSION = 'default';
const CLIENT_HINT = 'Web browser';
const MEMBER_PAGES = 20;

/** What the user is told for the errors the app reacts to (`ChatErrorName`). */
const FRIENDLY: Record<string, string> = {
	VaultKeyWrong: 'That recovery code is not right.',
	NoVault: 'Your account has no key backup.',
	VaultLocked: 'This device does not have the key backup yet.',
	NoPasskey: 'The key backup has no passkey of this site.',
	PrfUnavailable: 'The passkey could not be used.'
};

function friendly(e: unknown): Error {
	if (e instanceof Error) {
		if (e.name === 'VaultKeyWrong' && /passkey|prf/i.test(e.message)) {
			return new Error('That passkey does not open the key backup.');
		}
		const text = FRIENDLY[e.name];
		return text ? Object.assign(new Error(text), { name: e.name }) : e;
	}
	return new Error(String(e));
}

const toWrapper = (w: W.VaultWrapper): BackupWrapper => ({
	id: w.id,
	kind: w.kind === 'prf' ? 'passkey' : 'recoveryCode',
	...(w.rp_id ? { rpId: w.rp_id } : {}),
	createdAt: w.created_at
});

const notAvailable = (what: string) => Promise.reject(new Error(`${what} is not available in the web app yet.`));

/**
 * The backend on the Harmony client library in the browser (`harmony-wasm`): the same
 * `ChatClient` the desktop app uses, so behaviour matches. Encryption stays inside it.
 */
export class WasmBackend implements Backend {
	private store?: W.WasmKeyStore;
	private session?: W.WasmSession;
	private chat?: W.WasmChat;
	private listeners = new Set<(e: BackendEvent) => void>();
	/** Events that came before anyone listened (the app subscribes once it has loaded). */
	private early: BackendEvent[] = [];
	private views = new Map<Id, W.CommunityView>();
	/** Messages that wait for keys, by channel: listed again when keys arrive (the desktop's
	 * `recheck_pending`). */
	private waiting = new Map<Id, Set<Id>>();
	/** The tags of the reactions seen, by `message emoji`, to ask who reacted. */
	private tags = new Map<string, string>();
	private pictures = new Map<string, Promise<Blob | null>>();

	constructor(
		private mod: W.HarmonyWasm,
		private env: BrowserEnv
	) {}

	private get redirectUri() {
		return `${this.env.origin}/auth/callback`;
	}

	private async keyStore(): Promise<W.WasmKeyStore> {
		this.store ??= await this.mod.WebKeyStore.open();
		return this.store;
	}

	private client(): W.WasmChat {
		if (!this.chat) throw new Error('Not signed in.');
		return this.chat;
	}

	private async start(session: W.WasmSession): Promise<void> {
		this.session = session;
		const me = { fid: session.fid, sessionId: session.sessionId };
		this.chat = await this.mod.ChatClient.start(await this.keyStore(), session, (event) => {
			if (event.type === 'messageCreated' || event.type === 'messageDecrypted') this.note(event.message);
			if (event.type === 'reactionAdded' && event.emoji) this.tags.set(`${event.message_id} ${event.emoji}`, event.tag);
			if (event.type === 'keysUpdated' || (event.type === 'deviceApproved' && event.session_id === me.sessionId)) {
				void this.recheck();
			}
			for (const e of toEvents(event, me)) {
				if (e.type === 'message.created') this.tagsOf(event);
				this.emit(e);
			}
		});
	}

	private tagsOf(event: W.ChatEvent) {
		if (event.type !== 'messageCreated' && event.type !== 'messageDecrypted') return;
		for (const r of event.message.reactions ?? []) if (r.emoji) this.tags.set(`${event.message.id} ${r.emoji}`, r.tag);
	}

	/** Keeps track of a message that cannot be read yet, and forgets one that can. */
	private note(m: W.ChatMessage): W.ChatMessage {
		const set = this.waiting.get(m.channel_id);
		if (m.state === 'pending') {
			if (set) set.add(m.id);
			else this.waiting.set(m.channel_id, new Set([m.id]));
		} else if (set?.delete(m.id) && set.size === 0) {
			this.waiting.delete(m.channel_id);
		}
		return m;
	}

	/** Lists the channels with waiting messages again and hands on those now readable. */
	private async recheck(): Promise<void> {
		const chat = this.chat;
		if (!chat) return;
		for (const [channel, ids] of [...this.waiting]) {
			const page = await chat.listMessages(channel, { limit: 100 }).catch(() => null);
			for (const m of page?.items ?? []) {
				if (ids.has(m.id) && m.state === 'ready') this.emit({ type: 'message.created', message: this.shown(m) });
			}
		}
	}

	private emit(e: BackendEvent) {
		if (this.listeners.size === 0) this.early.push(e);
		for (const l of this.listeners) l(e);
	}

	private me(): User {
		return { ...userOf(this.client().fid), presence: 'online' };
	}

	// --- auth --------------------------------------------------------------

	async getAuthStatus(): Promise<AuthStatus> {
		if (!this.chat) {
			const saved = await (await this.keyStore()).load(SESSION);
			if (!saved) return { authenticated: false };
			await this.start(saved);
		}
		return { authenticated: true, user: this.me() };
	}

	async startLogin(returnTo?: string): Promise<void> {
		const login = this.mod.Login.start(this.env.origin, this.redirectUri, CLIENT_HINT);
		this.env.storage.setItem(LOGIN_KEY, login.save());
		if (returnTo) this.env.storage.setItem(RETURN_KEY, returnTo);
		else this.env.storage.removeItem(RETURN_KEY);
		this.env.navigate(login.authorizeUrl);
		// The page is left; nothing follows.
		await new Promise(() => {});
	}

	async completeLogin(callbackUrl: string): Promise<string | undefined> {
		const saved = this.env.storage.getItem(LOGIN_KEY);
		if (!saved) throw new Error('No sign-in was started in this tab.');
		const returnTo = this.env.storage.getItem(RETURN_KEY) ?? undefined;
		this.env.storage.removeItem(LOGIN_KEY);
		this.env.storage.removeItem(RETURN_KEY);
		const signedIn = await this.mod.Login.restore(saved).finish(callbackUrl);
		const session = await signedIn.enroll();
		await (await this.keyStore()).save(SESSION, session);
		this.chat?.close();
		await this.start(session);
		return returnTo;
	}

	async logout(): Promise<void> {
		// Ends the session on the server; offline, this device signs out all the same.
		await this.chat?.logout().catch(() => {});
		this.chat?.close();
		this.chat = undefined;
		this.session = undefined;
		this.views.clear();
		await (await this.keyStore()).remove(SESSION);
	}

	/** Runs a sensitive action; if the server wants it confirmed (core §6.6), the user
	 * confirms at the identity provider in a popup, which keeps this page and its client. */
	private async sensitive(run: (proof?: string) => Promise<void>): Promise<void> {
		try {
			await run();
		} catch (e) {
			const nonce = (e as { nonce?: string }).nonce;
			if (!(e instanceof Error) || e.name !== 'StepUpRequired' || !nonce || !this.session) throw friendly(e);
			const stepUp = await this.mod.StepUp.start(this.session, nonce, this.redirectUri);
			const back = await this.env.confirmInPopup(stepUp.authorizeUrl);
			await run(stepUp.finish(back)).catch((err) => Promise.reject(friendly(err)));
		}
	}

	// --- device approval ---------------------------------------------------

	approvalStatus(): Promise<Approval> {
		return this.client().approvalStatus();
	}

	async waitingSignIns(): Promise<SignInNotice[]> {
		return (await this.client().devicesWaiting()).map(toSignIn);
	}

	startVerification(session: Id): Promise<string> {
		return this.client().startVerification(session);
	}

	approveDevice(session: Id): Promise<void> {
		const chat = this.client();
		return this.sensitive((proof) => (proof ? chat.approveDevice(session, proof) : chat.approveDevice(session)));
	}

	rejectSignIn(session: Id): Promise<void> {
		return this.client().refuseDevice(session);
	}

	async backupStatus(): Promise<BackupStatus> {
		const s = await this.client().vaultStatus();
		return {
			exists: s.exists,
			hasPasskey: s.has_passkey,
			hasRecoveryCode: s.has_recovery_code,
			holdsKey: s.this_device_holds_key,
			records: s.record_count
		};
	}

	/** The passkeys of the key backup belong to this site; they are named by the account. */
	private passkeys(): W.PrfProvider {
		const fid = this.client().fid;
		return this.mod.webAuthnPrfProvider({ userName: fid, userDisplayName: fid });
	}

	async approveWithPasskey(): Promise<void> {
		await this.client().approveWithPasskey(this.passkeys()).catch((e) => {
			throw e instanceof Error && e.name === 'VaultKeyWrong'
				? new Error('That passkey does not open the key backup.')
				: friendly(e);
		});
	}

	async approveWithRecoveryCode(code: string): Promise<void> {
		await this.client().approveWithRecoveryCode(code).catch((e) => Promise.reject(friendly(e)));
	}

	startFresh(): Promise<void> {
		const chat = this.client();
		return this.sensitive((proof) => (proof ? chat.startFresh(proof) : chat.startFresh()));
	}

	// --- key backup --------------------------------------------------------

	async backupWrappers(): Promise<BackupWrapper[]> {
		return (await this.client().vaultWrappers()).map(toWrapper);
	}

	async addBackupPasskey(): Promise<BackupWrapper> {
		const chat = this.client();
		const added = await chat.addPasskey(this.passkeys()).catch((e) => Promise.reject(friendly(e)));
		await chat.backUpKeys().catch((e) => Promise.reject(friendly(e)));
		return toWrapper(added);
	}

	async createRecoveryCode(): Promise<string> {
		const chat = this.client();
		const code = await chat.createRecoveryCode().catch((e) => Promise.reject(friendly(e)));
		await chat.backUpKeys().catch((e) => Promise.reject(friendly(e)));
		return code;
	}

	removeBackupWrapper(id: Id): Promise<void> {
		return this.client().removeVaultWrapper(id).catch((e) => Promise.reject(friendly(e)));
	}

	deleteBackup(): Promise<void> {
		const chat = this.client();
		return this.sensitive((proof) => (proof ? chat.deleteVault(proof) : chat.deleteVault()));
	}

	backUpKeys(): Promise<number> {
		return this.client().backUpKeys().catch((e) => Promise.reject(friendly(e)));
	}

	restoreWithPasskey(): Promise<number> {
		return this.client()
			.restoreWithPasskey(this.passkeys())
			.catch((e) => Promise.reject(friendly(e)));
	}

	restoreWithRecoveryCode(code: string): Promise<number> {
		return this.client().restoreWithRecoveryCode(code).catch((e) => Promise.reject(friendly(e)));
	}

	// --- communities -------------------------------------------------------

	async listCommunities(): Promise<Community[]> {
		return (await this.client().listCommunities()).map(toCommunity);
	}

	async createCommunity(name: string): Promise<Community> {
		const view = await this.client().createCommunity(name);
		this.views.set(view.community.id, view);
		return toCommunity(view.community);
	}

	private async view(id: Id): Promise<W.CommunityView> {
		const view = await this.client().getCommunity(id);
		this.views.set(id, view);
		return view;
	}

	async listChannels(communityId: Id): Promise<{ categories: Category[]; channels: Channel[] }> {
		return toStructure(await this.view(communityId));
	}

	createChannel(): Promise<Channel> {
		return notAvailable('Creating channels');
	}

	async listMembers(communityId: Id): Promise<{ roles: Role[]; members: Member[]; users: User[]; mentionEveryone?: boolean }> {
		const chat = this.client();
		const view = this.views.get(communityId) ?? (await this.view(communityId));
		const members: W.Member[] = [];
		let after: string | undefined;
		for (let i = 0; i < MEMBER_PAGES; i++) {
			const page = await chat.listMembers(communityId, after);
			members.push(...page.items);
			if (typeof page.next !== 'string' || page.items.length === 0) break;
			after = page.next;
		}
		return { ...toMembers(members, view.roles ?? []), mentionEveryone: mayMentionEveryone(view) };
	}

	async listCommands(communityId: Id): Promise<BotCommand[]> {
		const bots = await this.client().listCommands(communityId);
		return bots.flatMap((b) => b.commands.map((c) => ({ bot: b.bot, ...c })));
	}

	focus(communityId: Id | null): Promise<void> {
		return this.client().focus(communityId);
	}

	async createInvite(communityId: Id): Promise<string> {
		return (await this.client().createInvite(communityId, {})).code;
	}

	/** The public preview of an invite on this server (harmony-chat §5.7). */
	async getInvite(code: string): Promise<InvitePreview | null> {
		const res = await this.env.fetch(`${this.env.origin}/.p2/harmony-chat/v0/invites/${encodeURIComponent(code)}`);
		if (!res.ok) return null;
		const p = (await res.json()) as {
			community?: { name?: string; member_count?: number };
			inviter?: { fid?: string; display_name?: string };
		};
		return {
			code,
			communityName: p.community?.name ?? '',
			memberCount: p.community?.member_count ?? 0,
			inviterName: p.inviter?.display_name || (p.inviter?.fid ? userOf(p.inviter.fid).displayName : 'Someone')
		};
	}

	async acceptInvite(code: string): Promise<Community> {
		const joined = (await this.client().acceptInvite(code)) as { community: W.Community };
		return toCommunity(joined.community);
	}

	// --- direct conversations ----------------------------------------------

	async listDirectConversations(): Promise<{ conversations: DirectConversation[]; users: User[] }> {
		// A request the user has not accepted is listed under the message requests.
		const conversations = (await this.client().listDms()).filter((c) => !c.request).map(toDm);
		const people = new Set(conversations.flatMap((c) => c.memberIds));
		return { conversations, users: [...people].map((f) => userOf(f)) };
	}

	async openDirectConversation(userIds: Id[]): Promise<DirectConversation> {
		const me = this.client().fid;
		return toDm(await this.client().createDm(userIds.filter((u) => u !== me)));
	}

	async listDmRequests(): Promise<DmRequest[]> {
		return (await this.client().listDmRequests()).map(toDmRequest);
	}

	async acceptDmRequest(id: Id): Promise<DirectConversation> {
		return toDm(await this.client().acceptDmRequest(id));
	}

	// --- messages ----------------------------------------------------------

	async getMessages(conversationId: Id, opts: { before?: Id; around?: Id; limit: number }): Promise<MessagePage> {
		const query: W.MessageQuery = {};
		if (opts.before) query.before = opts.before;
		if (opts.around) query.around = opts.around;
		query.limit = opts.limit;
		const page = await this.client().listMessages(conversationId, query);
		return {
			messages: page.items.map((m) => this.shown(m)),
			hasMore: page.has_more_before,
			hasMoreAfter: page.has_more_after
		};
	}

	/** A message for the UI, remembering what the backend needs of it later. */
	private shown(m: W.ChatMessage): Message {
		for (const r of m.reactions ?? []) if (r.emoji) this.tags.set(`${m.id} ${r.emoji}`, r.tag);
		return toMessage(this.note(m), this.client().fid);
	}

	async sendMessage(conversationId: Id, message: NewMessage): Promise<Message> {
		const draft: Parameters<W.WasmChat['sendMessage']>[1] = { text: message.content };
		if (message.replyTo) draft.reply_to = message.replyTo;
		if (message.mentions) draft.mentions = message.mentions;
		if (message.attachments?.length) draft.attachments = message.attachments.map((a) => a.ref as W.AttachmentRef);
		return this.shown(await this.client().sendMessage(conversationId, draft));
	}

	editMessage(conversationId: Id, messageId: Id, content: string): Promise<void> {
		return this.client().editMessage(conversationId, messageId, content);
	}

	deleteMessage(conversationId: Id, messageId: Id): Promise<void> {
		return this.client().deleteMessage(conversationId, messageId);
	}

	async setReaction(conversationId: Id, messageId: Id, emoji: string, on: boolean): Promise<void> {
		const chat = this.client();
		await (on ? chat.addReaction(conversationId, messageId, emoji) : chat.removeReaction(conversationId, messageId, emoji));
	}

	async reactionUsers(conversationId: Id, messageId: Id, emoji: string): Promise<Id[]> {
		const tag = this.tags.get(`${messageId} ${emoji}`);
		return tag ? this.client().listReactors(conversationId, messageId, tag) : [];
	}

	async uploadAttachment(conversationId: Id, file: File): Promise<Attachment> {
		const mime = file.type || 'application/octet-stream';
		const data = new Uint8Array(await file.arrayBuffer());
		const a = await this.client().uploadAttachment(conversationId, file.name, mime, data);
		return { id: a.id, name: a.name, size: a.size, mime: a.mime, ref: a };
	}

	async downloadAttachment(attachment: Attachment): Promise<Blob> {
		const bytes = await this.client().downloadAttachment(attachment.ref as W.AttachmentRef);
		return new Blob([bytes as BlobPart], { type: attachment.mime });
	}

	async listPins(conversationId: Id): Promise<Pin[]> {
		return (await this.client().listPins(conversationId)).map((p) => toPin(p, this.client().fid));
	}

	async setPinned(conversationId: Id, messageId: Id, pinned: boolean): Promise<void> {
		const chat = this.client();
		await (pinned ? chat.pinMessage(conversationId, messageId) : chat.unpinMessage(conversationId, messageId));
	}

	async loadPicture(ref: PictureRef): Promise<Blob | null> {
		const chat = this.client();
		const key = JSON.stringify(ref);
		let loading = this.pictures.get(key);
		if (!loading) {
			loading = (async () => {
				if ('user' in ref) {
					const id = (await chat.getProfile(ref.user)).avatar;
					return id ? chat.downloadActorImage(ref.user, id) : null;
				}
				const view = this.views.get(ref.community) ?? (await this.view(ref.community));
				const id = view.community[ref.kind];
				return id ? chat.downloadImage(ref.community, id) : null;
			})().then((bytes) => (bytes ? new Blob([bytes as BlobPart]) : null));
			this.pictures.set(key, loading);
			// A failed load is tried again next time.
			loading.catch(() => this.pictures.delete(key));
		}
		return loading;
	}

	// --- ephemeral state ---------------------------------------------------

	async sendTyping(conversationId: Id): Promise<void> {
		await this.client().sendTyping(conversationId);
	}

	async setPresence(presence: Presence): Promise<void> {
		await this.client().setPresence(presence);
	}

	async getReadStates(): Promise<ReadState[]> {
		const chat = this.client();
		const communities = await chat.listCommunities();
		const views = await Promise.all(communities.map((c) => this.views.get(c.id) ?? this.view(c.id)));
		const dms = (await chat.listDms()).filter((c) => !c.request);
		const channels = [...views.flatMap((v) => v.channels.filter((c) => isText(c.type))), ...dms];
		return toReadStates(channels, await chat.listReadStates());
	}

	async markRead(conversationId: Id, messageId: Id): Promise<void> {
		await this.client().markRead(conversationId, messageId);
	}

	// --- sessions ----------------------------------------------------------

	listSessions(): Promise<Session[]> {
		return notAvailable('The list of sessions');
	}

	revokeSession(): Promise<void> {
		return notAvailable('Signing out other sessions');
	}

	subscribe(listener: (event: BackendEvent) => void): Unsubscribe {
		this.listeners.add(listener);
		const early = this.early;
		this.early = [];
		for (const e of early) listener(e);
		return () => this.listeners.delete(listener);
	}
}
