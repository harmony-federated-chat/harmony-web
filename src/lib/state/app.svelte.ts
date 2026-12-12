// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { untrack } from 'svelte';
import type { Backend } from '../backend/backend';
import type {
	Attachment,
	BackendEvent,
	BotCommand,
	Category,
	Channel,
	Community,
	DirectConversation,
	DmRequest,
	Id,
	Member,
	Message,
	PictureRef,
	Pin,
	Presence,
	Role,
	Session,
	User
} from '../backend/types';
import { filterCommands, mentionsIn, resolve, toDisplay, type Mentionable } from '../logic/mentions';
import { insertMessage, markFailed, createPending, reconcile, retryPending } from '../logic/optimistic';
import { mergeOlder, oldestLoadedId } from '../logic/pagination';
import { applyReactionEvent, hasReacted, toggleReaction } from '../logic/reactions';
import { Files, mayAttach, safeFileName, type Preview, type Save } from '../logic/files';
import { PictureCache } from '../logic/pictures';
import { TypingThrottle, TypingTracker, typingLabel } from '../logic/typing';
import { ApprovalFlow, initialApproval } from '../logic/approval';
import { noStatus, statusLine, type UserStatus } from '../logic/status';
import { applyIncoming, markReadState, sumUnread, type ReadStates } from '../logic/unread';

export const PAGE_SIZE = 40;
const TYPING_TIMEOUT = 8000;
/** The server allows one typing signal per five seconds (the desktop sends every 5.5 s). */
const TYPING_SEND_INTERVAL = 5500;

export interface Conversation {
	messages: Message[];
	hasMore: boolean;
	loading: boolean;
	loaded: boolean;
	/** Newer messages exist than those loaded (after a jump to an old message). */
	hasNewer: boolean;
}

export type Theme = 'dark' | 'light' | 'system';

const empty = (): Conversation => ({ messages: [], hasMore: false, loading: false, loaded: false, hasNewer: false });

function readPref(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}
function writePref(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		/* storage can be unavailable; the preference then lasts for the session */
	}
}

export class AppState {
	ready = $state(false);
	meId = $state<Id | null>(null);
	users = $state<Record<Id, User>>({});
	communities = $state<Community[]>([]);
	structure = $state<Record<Id, { categories: Category[]; channels: Channel[] }>>({});
	roster = $state<Record<Id, { roles: Role[]; members: Member[]; mentionEveryone?: boolean }>>({});
	/** The slash commands of the bots of each community. */
	commands = $state<Record<Id, BotCommand[]>>({});
	dms = $state<DirectConversation[]>([]);
	/** Message requests (harmony-chat §3.3.1). */
	dmRequests = $state<DmRequest[]>([]);
	/** Device approval: this device's state and the new sign-ins of others. */
	approvalUi = $state(initialApproval());
	/** Whether the live connection is up; `null` before it first connected. */
	connected = $state<boolean | null>(null);
	conversations = $state<Record<Id, Conversation>>({});
	readStates = $state<ReadStates>({});
	sessions = $state<Session[]>([]);
	/** What people wrote about themselves (custom status, activity), by user. */
	statuses = $state<Record<Id, UserStatus>>({});
	/** The profile page that is open (who, and which community's roles it shows). */
	profileOpen = $state<{ userId: Id; communityId?: Id } | null>(null);
	/** The "Set status" dialog is open. */
	statusOpen = $state(false);
	collapsed = $state<Record<Id, boolean>>({});
	replyTo = $state<Record<Id, Id | undefined>>({});
	/** Conversation the user is looking at, for unread bookkeeping. */
	activeId = $state<Id | null>(null);
	theme = $state<Theme>('dark');
	navOpen = $state(false);
	membersOpen = $state(false);
	error = $state<string | null>(null);
	private tick = $state(0);
	/** The message the user is asked to confirm deleting. */
	deleting = $state<{ conversationId: Id; messageId: Id } | null>(null);
	/** Pinned messages by conversation, newest pin first (loaded when it opens). */
	pins = $state<Record<Id, Pin[]>>({});
	pinsOpen = $state(false);
	/** Who reacted, by `message emoji`, once asked. */
	private reactors = $state<Record<string, Id[]>>({});
	private asking = new Set<string>();
	/** Attachment previews and saves; `filesTick` makes the views follow. */
	private files = new Files();
	private filesTick = $state(0);
	private pictureCache = new PictureCache();
	private pictureUrls = $state<Record<string, string>>({});

	private typing = new TypingTracker(TYPING_TIMEOUT);
	private throttle = new TypingThrottle(TYPING_SEND_INTERVAL);
	private unsubscribe?: () => void;
	private nonceCounter = 0;

	/** Set once `boot` has it; the UI renders only after that (`ready`). */
	backend!: Backend;
	approval!: ApprovalFlow;
	private backendPromise: Promise<Backend>;

	constructor(backend: Backend | Promise<Backend>) {
		this.backendPromise = Promise.resolve(backend);
		const saved = readPref('harmony.theme');
		if (saved === 'dark' || saved === 'light' || saved === 'system') this.theme = saved;
	}

	/** Waits for the backend (the WebAssembly client loads first). */
	async boot(): Promise<void> {
		if (this.backend) return;
		this.backend = await this.backendPromise;
		this.approval = new ApprovalFlow(this.backend, this.approvalUi, (text) => (this.error = text));
	}

	get me(): User | null {
		return this.meId ? (this.users[this.meId] ?? null) : null;
	}

	// --- bootstrap -------------------------------------------------------

	async init(): Promise<void> {
		if (this.ready) return;
		try {
			await this.boot();
			const auth = await this.backend.getAuthStatus();
			if (auth.authenticated && auth.user) await this.signedIn(auth.user);
		} catch (e) {
			this.error = `Could not start: ${e instanceof Error ? e.message : String(e)}`;
		}
		this.ready = true;
	}

	/** The sign-in page's way back (`/auth/callback`): finishes the sign-in and returns the
	 * path the user started from. */
	async completeLogin(callbackUrl: string): Promise<string | undefined> {
		await this.boot();
		const back = await this.backend.completeLogin(callbackUrl);
		const auth = await this.backend.getAuthStatus();
		if (auth.user) await this.signedIn(auth.user);
		this.ready = true;
		return back;
	}

	private async signedIn(user: User) {
		this.users[user.id] = user;
		this.meId = user.id;
		await this.loadAll();
	}

	private async loadAll() {
		const [communities, dms, reads, requests] = await Promise.all([
			this.backend.listCommunities(),
			this.backend.listDirectConversations(),
			this.backend.getReadStates(),
			this.backend.listDmRequests().catch(() => [] as DmRequest[]),
			this.approval.load()
		]);
		this.communities = communities;
		this.dms = dms.conversations;
		this.dmRequests = requests;
		for (const u of dms.users) this.users[u.id] = u;
		this.readStates = Object.fromEntries(reads.map((r) => [r.conversationId, r]));
		void this.loadOwnStatus();
		// Channel lists are needed for the unread badges on the community rail.
		await Promise.all(communities.map((c) => this.loadCommunity(c.id)));
		this.unsubscribe?.();
		this.unsubscribe = this.backend.subscribe((e) => this.handleEvent(e));
	}

	async loadCommunity(id: Id): Promise<void> {
		const [chans, members, commands] = await Promise.all([
			this.backend.listChannels(id),
			this.backend.listMembers(id).catch(() => ({ roles: [], members: [], users: [], mentionEveryone: false })),
			this.backend.listCommands(id).catch((): BotCommand[] => [])
		]);
		this.structure[id] = chans;
		this.roster[id] = { roles: members.roles, members: members.members, mentionEveryone: members.mentionEveryone };
		this.commands[id] = commands;
		for (const u of members.users) this.users[u.id] = u;
	}

	async login(returnTo?: string) {
		await this.backend.startLogin(returnTo);
		await this.completeSignIn();
	}

	/** Takes over a session that was just made (the redirect's, or an approved device's). */
	async completeSignIn() {
		const auth = await this.backend.getAuthStatus();
		if (auth.user) {
			this.users[auth.user.id] = auth.user;
			this.meId = auth.user.id;
			await this.loadAll();
		}
	}

	async logout() {
		await this.backend.logout();
		this.unsubscribe?.();
		this.meId = null;
		this.conversations = {};
		this.communities = [];
		this.dms = [];
		this.dmRequests = [];
		this.statuses = {};
		this.approvalUi = initialApproval();
		this.approval = new ApprovalFlow(this.backend, this.approvalUi, (text) => (this.error = text));
	}

	// --- lookups ---------------------------------------------------------

	userName(id: Id): string {
		// Someone not loaded yet is named by their address, like on the desktop.
		return this.users[id]?.displayName ?? (id.includes('@') ? id.split('@')[0] : 'Unknown user');
	}

	community(id: Id): Community | undefined {
		return this.communities.find((c) => c.id === id);
	}

	channel(communityId: Id, channelId: Id): Channel | undefined {
		return this.structure[communityId]?.channels.find((c) => c.id === channelId);
	}

	dm(id: Id): DirectConversation | undefined {
		return this.dms.find((d) => d.id === id);
	}

	dmTitle(dm: DirectConversation): string {
		if (dm.name) return dm.name;
		return dm.memberIds
			.filter((m) => m !== this.me?.id)
			.map((m) => this.userName(m))
			.join(', ');
	}

	/** The other participant of a 1:1 DM, for presence display. */
	dmPeer(dm: DirectConversation): User | undefined {
		if (dm.kind !== 'dm') return undefined;
		const other = dm.memberIds.find((m) => m !== this.me?.id);
		return other ? this.users[other] : undefined;
	}

	/** Returns the reactive proxy; mutating the object passed to `??=` would bypass it. */
	private ensure(id: Id): Conversation {
		if (!this.conversations[id]) this.conversations[id] = empty();
		return this.conversations[id];
	}

	conversation(id: Id): Conversation {
		return this.conversations[id] ?? empty();
	}

	unreadFor(id: Id) {
		return this.readStates[id] ?? { unread: 0, mentions: 0 };
	}

	communityUnread(communityId: Id) {
		const ids = (this.structure[communityId]?.channels ?? []).map((c) => c.id);
		return sumUnread(this.readStates, ids);
	}

	dmUnread() {
		return sumUnread(
			this.readStates,
			this.dms.map((d) => d.id)
		);
	}

	typingNames(conversationId: Id): string {
		void this.tick; // re-evaluate when the timer fires
		const ids = this.typing.who(conversationId, Date.now()).filter((u) => u !== this.me?.id);
		return typingLabel(ids.map((u) => this.userName(u)));
	}

	// --- conversations ---------------------------------------------------

	/** Tells the server which community is in view: it then sends who of its members is online. A new
	 * connection starts with no focus, so this is repeated when it is up (desktop `restore_connection_state`). */
	private focus() {
		// Read untracked: `open` runs inside an effect, which must not depend on the whole structure.
		const community = untrack(() => (this.activeId ? this.communityOf(this.activeId) : undefined));
		void this.backend.focus(community ?? null).catch(() => {});
	}

	/** Loads the newest page the first time a conversation is opened. */
	async open(conversationId: Id): Promise<void> {
		this.activeId = conversationId;
		this.focus();
		const conv = this.ensure(conversationId);
		if (!conv.loaded && !conv.loading) {
			conv.loading = true;
			try {
				const page = await this.backend.getMessages(conversationId, { limit: PAGE_SIZE });
				// Events may have arrived while loading; merge instead of replace.
				conv.messages = mergeOlder(conv.messages, page.messages);
				conv.hasMore = page.hasMore;
				conv.hasNewer = false;
				conv.loaded = true;
			} catch (e) {
				this.error = String(e);
			} finally {
				conv.loading = false;
			}
		}
		this.markConversationRead(conversationId);
		void this.loadPins(conversationId);
		this.startPreviews(conversationId);
	}

	async loadOlder(conversationId: Id): Promise<void> {
		const conv = this.conversations[conversationId];
		if (!conv || conv.loading || !conv.hasMore) return;
		conv.loading = true;
		try {
			const page = await this.backend.getMessages(conversationId, {
				limit: PAGE_SIZE,
				before: oldestLoadedId(conv.messages)
			});
			conv.messages = mergeOlder(conv.messages, page.messages);
			conv.hasMore = page.hasMore;
		} finally {
			conv.loading = false;
		}
	}

	markConversationRead(conversationId: Id) {
		const list = this.conversations[conversationId]?.messages;
		const last = list?.findLast((m) => !m.id.startsWith('pending:'));
		if (!last) return;
		const state = this.readStates[conversationId];
		if (state && state.unread === 0 && state.lastReadId === last.id) return;
		this.readStates = markReadState(this.readStates, conversationId, last.id);
		void this.backend.markRead(conversationId, last.id);
	}

	// --- messages --------------------------------------------------------

	async send(conversationId: Id, content: string, files: File[] = []): Promise<void> {
		const resolved = resolve(content.trim(), this.mentionables(conversationId));
		const text = resolved.text;
		const mentions = { users: resolved.users, roles: resolved.roles, everyone: resolved.everyone };
		if (!text && files.length === 0) return;
		if (!this.me) return;
		for (const [i, f] of files.entries()) {
			const why = mayAttach(i, 0, f.size);
			if (why) {
				this.error = why;
				return;
			}
		}
		const nonce = `${Date.now().toString(36)}-${++this.nonceCounter}`;
		const replyTo = this.replyTo[conversationId];
		this.replyTo[conversationId] = undefined;
		const conv = this.ensure(conversationId);
		let attachments: Attachment[] = [];
		const pending = createPending({
			nonce,
			conversationId,
			authorId: this.me.id,
			content: text,
			now: Date.now(),
			replyTo,
			attachments: files.map((f) => ({ id: 'tmp:' + f.name, name: f.name, size: f.size, mime: f.type }))
		});
		conv.messages = insertMessage(conv.messages, pending);
		try {
			attachments = await Promise.all(files.map((f) => this.backend.uploadAttachment(conversationId, f)));
			const sent = await this.backend.sendMessage(conversationId, { content: text, replyTo, attachments, mentions, nonce });
			conv.messages = reconcile(conv.messages, nonce, sent);
		} catch {
			conv.messages = markFailed(conv.messages, nonce);
		}
		this.markConversationRead(conversationId);
	}

	async retry(conversationId: Id, nonce: string): Promise<void> {
		const conv = this.conversations[conversationId];
		const m = conv?.messages.find((x) => x.nonce === nonce);
		if (!conv || !m) return;
		conv.messages = retryPending(conv.messages, nonce);
		try {
			const sent = await this.backend.sendMessage(conversationId, {
				content: m.content,
				mentions: mentionsIn(m.content),
				replyTo: m.replyTo,
				attachments: m.attachments.filter((a) => !a.id.startsWith('tmp:')),
				nonce
			});
			conv.messages = reconcile(conv.messages, nonce, sent);
		} catch {
			conv.messages = markFailed(conv.messages, nonce);
		}
	}

	discardFailed(conversationId: Id, nonce: string) {
		const conv = this.conversations[conversationId];
		if (conv) conv.messages = conv.messages.filter((m) => m.nonce !== nonce || m.delivery !== 'failed');
	}

	async edit(conversationId: Id, messageId: Id, typed: string) {
		const content = resolve(typed, this.mentionables(conversationId)).text;
		await this.backend.editMessage(conversationId, messageId, content);
		this.applyEdit(conversationId, messageId, content);
	}

	/** Deleting asks first ("Delete message?"); with Shift held it goes at once. */
	askDelete(conversationId: Id, messageId: Id, skipAsking: boolean) {
		if (skipAsking) void this.remove(conversationId, messageId);
		else this.deleting = { conversationId, messageId };
	}

	cancelDelete() {
		this.deleting = null;
	}

	async confirmDelete() {
		const d = this.deleting;
		this.deleting = null;
		if (d) await this.remove(d.conversationId, d.messageId);
	}

	async remove(conversationId: Id, messageId: Id) {
		try {
			await this.backend.deleteMessage(conversationId, messageId);
			this.applyDelete(conversationId, messageId);
		} catch (e) {
			this.error = `Could not delete the message: ${e instanceof Error ? e.message : String(e)}`;
		}
	}

	async react(conversationId: Id, messageId: Id, emoji: string) {
		if (!this.me) return;
		const conv = this.conversations[conversationId];
		const m = conv?.messages.find((x) => x.id === messageId);
		if (!m) return;
		const on = !m.reactions.some((r) => r.emoji === emoji && hasReacted(r, this.me!.id));
		// Optimistic toggle; the server's event confirms the count.
		const before = m.reactions;
		m.reactions = toggleReaction(m.reactions, emoji, this.me.id);
		delete this.reactors[`${messageId} ${emoji}`];
		try {
			await this.backend.setReaction(conversationId, messageId, emoji, on);
		} catch {
			m.reactions = before;
		}
	}

	/** Asks who reacted, once (desktop `ReactionHover`). */
	async loadReactors(conversationId: Id, messageId: Id, emoji: string) {
		const key = `${messageId} ${emoji}`;
		if (this.reactors[key] || this.asking.has(key)) return;
		this.asking.add(key);
		try {
			this.reactors[key] = await this.backend.reactionUsers(conversationId, messageId, emoji);
		} catch {
			/* the hover then shows the count only */
		} finally {
			this.asking.delete(key);
		}
	}

	reactorNames(messageId: Id, emoji: string): string[] {
		return (this.reactors[`${messageId} ${emoji}`] ?? []).map((u) => this.userName(u));
	}

	/** The community a channel belongs to. */
	private communityOf(conversationId: Id): Id | undefined {
		return Object.keys(this.structure).find((c) => this.structure[c].channels.some((ch) => ch.id === conversationId));
	}

	/** People who can be mentioned where the user is: the members of the community or the other
	 * people of the DM, and in a community its roles and `@everyone`. Roles that are not mentionable,
	 * and `@everyone`, are offered only with the permission (desktop `mentionables`). */
	mentionables(conversationId: Id): Mentionable[] {
		const dm = this.dms.find((d) => d.id === conversationId);
		const community = dm ? undefined : this.communityOf(conversationId);
		const ids = dm ? dm.memberIds : community ? (this.roster[community]?.members ?? []).map((m) => m.userId) : [];
		const out: Mentionable[] = [...new Set(ids.filter((u) => u !== this.meId))].map((u) => ({ kind: 'user', id: u, name: this.userName(u) }));
		const roster = community ? this.roster[community] : undefined;
		if (community && roster) {
			const all = !!roster.mentionEveryone;
			for (const r of roster.roles) if (r.id !== community && (r.mentionable || all)) out.push({ kind: 'role', id: r.id, name: r.name, color: r.color });
			if (all) out.push({ kind: 'everyone', id: '', name: 'everyone' });
		}
		return out;
	}

	/** The bot commands to offer for the word typed after the `/`: those of bots that are still members. */
	commandCandidates(conversationId: Id, query: string): BotCommand[] {
		const community = this.communityOf(conversationId);
		if (!community) return [];
		const members = new Set((this.roster[community]?.members ?? []).map((m) => m.userId));
		return filterCommands((this.commands[community] ?? []).filter((c) => members.has(c.bot)), query);
	}

	/** The name of a role of any community. */
	roleName(id: Id): string | undefined {
		for (const r of Object.values(this.roster)) {
			const role = r.roles.find((x) => x.id === id);
			if (role) return role.name;
		}
		return undefined;
	}

	/** Message text for editing: `<@fid>` shown as `@Name`. */
	mentionText(content: string): string {
		return toDisplay(content, (u) => (this.users[u] ? this.userName(u) : undefined), (r) => this.roleName(r));
	}

	/** Messages that came while the connection was down are not events: the read states say what is
	 * unread. The conversation in view stays as it is (it is being read). */
	private async refreshReads() {
		try {
			const reads = await this.backend.getReadStates();
			const next: ReadStates = Object.fromEntries(reads.map((r) => [r.conversationId, r]));
			const open = this.activeId;
			if (open && this.readStates[open]) next[open] = this.readStates[open];
			else if (open) delete next[open];
			this.readStates = next;
		} catch {
			/* the badges stay as they are */
		}
	}

	// --- pins ------------------------------------------------------------

	async loadPins(conversationId: Id) {
		try {
			this.pins[conversationId] = await this.backend.listPins(conversationId);
		} catch {
			/* no pins shown */
		}
	}

	pinsOf(conversationId: Id): Pin[] {
		return this.pins[conversationId] ?? [];
	}

	isPinned(conversationId: Id, messageId: Id): boolean {
		return this.pinsOf(conversationId).some((p) => p.message.id === messageId);
	}

	async setPinned(conversationId: Id, messageId: Id, pinned: boolean) {
		try {
			await this.backend.setPinned(conversationId, messageId, pinned);
			await this.loadPins(conversationId);
		} catch (e) {
			this.error = `Could not ${pinned ? 'pin' : 'unpin'} the message: ${e instanceof Error ? e.message : String(e)}`;
		}
	}

	// --- jump to a message -----------------------------------------------

	/** Makes `messageId` available in the conversation: it is, or the page around it replaces what
	 * is loaded. False if it cannot be found. */
	async jumpTo(conversationId: Id, messageId: Id): Promise<boolean> {
		const conv = this.ensure(conversationId);
		if (conv.messages.some((m) => m.id === messageId)) return true;
		try {
			const page = await this.backend.getMessages(conversationId, { around: messageId, limit: PAGE_SIZE });
			if (!page.messages.some((m) => m.id === messageId)) return false;
			conv.messages = page.messages;
			conv.hasMore = page.hasMore;
			conv.hasNewer = page.hasMoreAfter ?? false;
			conv.loaded = true;
			return true;
		} catch {
			return false;
		}
	}

	/** Back to the newest messages after a jump. */
	async loadLatest(conversationId: Id) {
		const conv = this.ensure(conversationId);
		const page = await this.backend.getMessages(conversationId, { limit: PAGE_SIZE });
		conv.messages = page.messages;
		conv.hasMore = page.hasMore;
		conv.hasNewer = false;
		this.markConversationRead(conversationId);
	}

	// --- attachments and pictures ----------------------------------------

	preview(id: Id): Preview | undefined {
		void this.filesTick;
		return this.files.preview(id);
	}

	saveState(id: Id): Save | undefined {
		void this.filesTick;
		return this.files.save(id);
	}

	private async fetchPreview(conversationId: Id, a: Attachment) {
		try {
			const blob = await this.backend.downloadAttachment(a);
			this.files.previewDone(a.id, { url: URL.createObjectURL(blob) });
		} catch (e) {
			this.files.previewDone(a.id, { error: e instanceof Error ? e.message : String(e) });
		}
		this.filesTick++;
		void conversationId;
	}

	/** Fetches the previews of the images in view that are small enough. */
	startPreviews(conversationId: Id) {
		// Called from effects (opening a conversation): it must not subscribe to what it changes.
		untrack(() => {
			const list = this.conversations[conversationId]?.messages ?? [];
			for (const a of this.files.startPreviews(list)) {
				void this.fetchPreview(conversationId, a).then(() => this.startPreviews(conversationId));
			}
			this.filesTick++;
		});
	}

	/** "Show" on an image that was not fetched, or "Try again". */
	showImage(conversationId: Id, a: Attachment) {
		if (this.files.startOne(a)) {
			this.filesTick++;
			void this.fetchPreview(conversationId, a);
		}
	}

	/** Downloads the file through the browser. */
	async saveFile(a: Attachment) {
		if (!this.files.beginSave(a.id)) return;
		this.filesTick++;
		try {
			const blob = await this.backend.downloadAttachment(a);
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = safeFileName(a.name);
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
			this.files.saveDone(a.id, {});
		} catch (e) {
			this.files.saveDone(a.id, { error: e instanceof Error ? e.message : String(e) });
		}
		this.filesTick++;
	}

	/** The URL of a picture once loaded; the first ask fetches it. Letters show until then. */
	pictureUrl(ref: PictureRef): string | undefined {
		const key = JSON.stringify(ref);
		if (this.pictureCache.request(key)) {
			void this.backend
				.loadPicture(ref)
				.then((blob) => this.pictureCache.loaded(key, blob ? URL.createObjectURL(blob) : null))
				.catch(() => this.pictureCache.loaded(key, null))
				.then(() => {
					const url = this.pictureCache.get(key);
					if (url) this.pictureUrls[key] = url;
				});
		}
		return this.pictureUrls[key];
	}

	setReply(conversationId: Id, messageId: Id | undefined) {
		this.replyTo[conversationId] = messageId;
	}

	notifyTyping(conversationId: Id) {
		if (this.throttle.shouldSend(conversationId, Date.now())) void this.backend.sendTyping(conversationId).catch(() => {});
	}

	// --- events ----------------------------------------------------------

	private applyUpdate(message: Message) {
		const conv = this.conversations[message.conversationId];
		if (!conv) return;
		conv.messages = conv.messages.map((m) => (m.id === message.id ? { ...message, nonce: m.nonce } : m));
	}

	private applyEdit(conversationId: Id, messageId: Id, content: string) {
		const conv = this.conversations[conversationId];
		if (!conv) return;
		conv.messages = conv.messages.map((m) =>
			m.id === messageId ? { ...m, content, editedAt: Date.now(), delivery: 'sent', problem: undefined } : m
		);
	}

	private applyDelete(conversationId: Id, messageId: Id) {
		const conv = this.conversations[conversationId];
		if (conv) conv.messages = conv.messages.filter((m) => m.id !== messageId);
	}

	handleEvent(e: BackendEvent) {
		switch (e.type) {
			case 'message.created': {
				const m = e.message;
				this.typing.clear(m.conversationId, m.authorId);
				const conv = this.conversations[m.conversationId];
				// After a jump the loaded page is not at the end: a newer message would leave a gap.
				if (conv && !conv.hasNewer) conv.messages = insertMessage(conv.messages, m);
				if (conv && m.conversationId === this.activeId) this.startPreviews(m.conversationId);
				const dm = this.dms.find((d) => d.id === m.conversationId);
				if (dm) {
					dm.lastMessageAt = m.createdAt;
					this.dms = [...this.dms].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
				}
				if (m.authorId !== this.me?.id) {
					const community = this.communityOf(m.conversationId);
					const mine = community ? this.roster[community]?.members.find((x) => x.userId === this.me?.id) : undefined;
					this.readStates = applyIncoming(this.readStates, m, {
						activeId: this.activeId,
						selfId: this.me?.id ?? '',
						selfRoles: mine?.roleIds ?? []
					});
				}
				if (m.conversationId === this.activeId) this.markConversationRead(m.conversationId);
				break;
			}
			case 'reaction.changed': {
				const m = this.conversations[e.conversationId]?.messages.find((x) => x.id === e.messageId);
				if (m && this.meId) m.reactions = applyReactionEvent(m.reactions, e, this.meId);
				if (m?.reactions) for (const r of m.reactions) delete this.reactors[`${m.id} ${r.emoji}`];
				break;
			}
			case 'pins.changed':
				// Someone pinned or unpinned: the list of a channel that was looked at is read again.
				if (this.pins[e.conversationId] || this.activeId === e.conversationId) void this.loadPins(e.conversationId);
				break;
			case 'read.updated': {
				const list = this.conversations[e.conversationId]?.messages;
				const last = list?.findLast((m) => !m.id.startsWith('pending:'));
				if (last && e.lastReadId && e.lastReadId >= last.id) {
					this.readStates = { ...markReadState(this.readStates, e.conversationId, e.lastReadId), [e.conversationId]: { conversationId: e.conversationId, lastReadId: e.lastReadId, unread: 0, mentions: e.mentions } };
				}
				break;
			}
			case 'message.updated':
				this.applyUpdate(e.message);
				break;
			case 'message.deleted':
				this.applyDelete(e.conversationId, e.messageId);
				break;
			case 'typing':
				if (e.userId === this.me?.id) break;
				this.typing.note(e.conversationId, e.userId, Date.now());
				this.tick = Date.now();
				setTimeout(() => (this.tick = Date.now()), TYPING_TIMEOUT + 50);
				break;
			case 'presence':
				if (this.users[e.userId]) this.users[e.userId].presence = e.presence;
				break;
			case 'status':
				this.statuses[e.userId] = e.status;
				this.tick = Date.now();
				break;
			case 'channel.created':
				this.structure[e.channel.communityId]?.channels.push(e.channel);
				break;
			case 'conversation.created':
				if (!this.dms.some((d) => d.id === e.conversation.id)) this.dms = [e.conversation, ...this.dms];
				for (const id of e.conversation.memberIds) this.users[id] ??= this.placeholder(id);
				break;
			case 'message.edited':
				this.applyEdit(e.conversationId, e.messageId, e.content);
				break;
			case 'community.created':
				this.structure[e.community.id] = { categories: e.categories, channels: e.channels };
				if (!this.communities.some((c) => c.id === e.community.id)) {
					this.communities = [...this.communities, e.community];
					void this.loadCommunity(e.community.id).catch(() => {});
				}
				break;
			case 'community.removed':
				this.communities = this.communities.filter((c) => c.id !== e.communityId);
				break;
			case 'channel.deleted': {
				const s = this.structure[e.communityId];
				if (s) s.channels = s.channels.filter((c) => c.id !== e.channelId);
				break;
			}
			case 'dm.request':
				if (!this.dmRequests.some((r) => r.id === e.request.id)) this.dmRequests = [...this.dmRequests, e.request];
				break;
			case 'connection':
				this.connected = e.connected;
				if (e.connected) {
					void this.refreshReads();
					this.focus();
				}
				break;
			case 'approval.changed':
			case 'approval.code':
			case 'signin.new':
			case 'signin.approved':
				this.approval.event(e);
				break;
		}
	}

	private placeholder(id: Id): User {
		return { id, handle: id, displayName: this.userName(id), presence: 'offline' };
	}

	/** Accepts a message request: the conversation opens. */
	async acceptDmRequest(id: Id): Promise<DirectConversation> {
		const dm = await this.backend.acceptDmRequest(id);
		this.dmRequests = this.dmRequests.filter((r) => r.id !== id);
		this.handleEvent({ type: 'conversation.created', conversation: dm });
		return dm;
	}

	// --- communities -----------------------------------------------------

	async createCommunity(name: string): Promise<Community> {
		const c = await this.backend.createCommunity(name);
		await this.loadCommunity(c.id);
		// The live event may have added it already.
		if (!this.communities.some((x) => x.id === c.id)) this.communities = [...this.communities, c];
		return c;
	}

	async createChannel(communityId: Id, name: string, categoryId: Id | null): Promise<Channel> {
		const before = this.structure[communityId]?.channels.length ?? 0;
		const ch = await this.backend.createChannel(communityId, name, categoryId);
		// The event may already have added it.
		const list = this.structure[communityId];
		if (list && list.channels.length === before) list.channels.push(ch);
		return ch;
	}

	async joinInvite(code: string): Promise<Community> {
		const c = await this.backend.acceptInvite(code);
		if (!this.communities.some((x) => x.id === c.id)) {
			await this.loadCommunity(c.id);
			this.communities = [...this.communities, c];
		}
		return c;
	}

	toggleCategory(id: Id) {
		this.collapsed[id] = !this.collapsed[id];
	}

	// --- sessions, preferences -------------------------------------------

	async loadSessions() {
		this.sessions = await this.backend.listSessions();
	}

	/** Signs out every other device (a sensitive action); returns how many. */
	async revokeOtherSessions(): Promise<number> {
		const n = await this.backend.revokeOtherSessions();
		await this.loadSessions();
		return n;
	}

	/** The line under a name: the custom status, else the activity. */
	statusLineOf(id: Id): string | null {
		void this.tick;
		const s = this.statuses[id];
		return s ? statusLine(s, Date.now()) : null;
	}

	/** Loads the own status at start. */
	async loadOwnStatus() {
		if (!this.meId) return;
		this.statuses[this.meId] = await this.backend.loadStatus().catch(() => noStatus());
	}

	async saveStatus(status: UserStatus): Promise<void> {
		const saved = await this.backend.setStatus(status);
		if (this.meId) this.statuses[this.meId] = saved;
	}

	openProfile(userId: Id, communityId?: Id) {
		this.profileOpen = { userId, ...(communityId ? { communityId } : {}) };
	}

	/** A new avatar or banner of the user: pictures of theirs are fetched again. */
	forgetPictures(userId: Id) {
		for (const key of this.pictureCache.forget((k) => k.includes(`"user":${JSON.stringify(userId)}`))) {
			delete this.pictureUrls[key];
		}
	}

	async revokeSession(id: Id) {
		await this.backend.revokeSession(id);
		this.sessions = this.sessions.filter((s) => s.id !== id);
	}

	async setPresence(p: Presence) {
		await this.backend.setPresence(p);
		if (this.me) this.users[this.me.id].presence = p;
	}

	setTheme(theme: Theme) {
		this.theme = theme;
		writePref('harmony.theme', theme);
		this.applyTheme();
	}

	applyTheme() {
		if (typeof document === 'undefined') return;
		const dark = this.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : this.theme === 'dark';
		document.documentElement.dataset.theme = dark ? 'dark' : 'light';
	}
}
