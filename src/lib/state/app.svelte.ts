// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { InviteCache } from '../logic/invite-cache.svelte';
import { inviteLinks, type InviteRef } from '../logic/invite-card';
import type { TakeState, Unsent } from '../backend/owner';
import type { Edges } from '../logic/place-near';
import { notAskedNote } from '../logic/write';
import { isBlockedDm, isBlockedMessage, listedDms } from '../logic/blocks';
import { askLogoutRisk, removedText, type LogoutRisk } from '../logic/wayout';
import { drafts } from '../logic/drafts';
import { dropKept, mayRescue, showsMore, stash, takeKept, takeTrace, writesElsewhere, type StuckTrace } from '../logic/rescue';
import { countUnsent } from '../logic/unsent';
import { untrack } from 'svelte';
import { VoiceUi } from './voice.svelte';
import type { Backend } from '../backend/backend';
import type { PersonaMark,
	Attachment,
	BackendEvent,
	BotCommand,
	Category,
	Channel,
	Community,
	CustomEmoji,
	EmojiGroup,
	EmojiPicture,
	DeviceMark,
	DirectConversation,
	DmRequest,
	RequestText,
	Id,
	Member,
	Expressions,
	MdBlock,
	MemberList,
	Message,
	ModPerms,
	PersonaFor,
	PictureRef,
	ParticipantChange,
	Pin,
	ThreadInfo,
	NewMessage,
	Presence,
	Role,
	Session,
	Sticker,
	User,
	Held,
	OwnProfile
} from '../backend/types';
import { addPick, editChannels, picksAfterEdit, filterCommands, mentionsIn, namingChannels, parseCommand, resolve, toDisplay, type ChannelPick, type ChannelRef, type Mentionable } from '../logic/mentions';
import { compareMessages, insertMessage, markFailed, withoutArrived, createPending, reconcile, retryPending, messageName } from '../logic/optimistic';
import { mergeOlder, oldestLoadedId } from '../logic/pagination';
import { applyReactionEvent, chosenReaction, hasReacted, reactionKey, toggleReaction } from '../logic/reactions';
import { Files, mayAttach, safeFileName, type Preview, type Save } from '../logic/files';
import { SvelteMap } from 'svelte/reactivity';
import { disablePush, dmPushTrigger, pushStatus, syncHostPush } from '../logic/push';
import { browserHostPush, browserPush, closeShown } from '../logic/push-browser';
import { clearTold } from '../logic/push-setting';
import { PictureCache } from '../logic/pictures';
import { TypingThrottle, TypingTracker, typingLabel } from '../logic/typing';
import { ApprovalFlow, initialApproval } from '../logic/approval';
import { DevicesState } from './devices.svelte';
import { OwnProfileState } from './own-profile.svelte';
import { clearOwnStatus, readOwnStatus, writeOwnStatus } from '../logic/own-status';
import { logoutText } from '../logic/signout';
import { isDenied, PIN_DENIED_TEXT, plainText, UNPIN_DENIED_TEXT } from '../logic/errors';
import { NO_PERSONAS_TEXT } from '../logic/personas';
import type { MdContext } from '../logic/markdown';
import { snippet } from '../logic/snippet';
import { EmojiUsage } from '../logic/emoji-usage';
import { NO_PERMS } from '../logic/moderation';
import { draftPeer, isDraft, notAskedLine, requestNote } from '../logic/dm-draft';
import { goto } from '$app/navigation';
import { channelPath, threadPath } from '../logic/routes';
import { ManageState } from './manage.svelte';
import { shownAs, shownByAddress, type Shown } from '../logic/personas';
import { PersonasState, type Chosen } from './personas.svelte';
import { PrefsState } from './prefs.svelte';
import { ThreadState } from './threads.svelte';
import { LaneState } from './lanes.svelte';
import { NavState } from './nav.svelte';
import { Pwa } from './pwa.svelte';
import {
	DESCRIPTION_MAX,
	EMOJI_BYTES,
	MAX_ANIMATED_EMOJI,
	MAX_STATIC_EMOJI,
	MAX_STICKERS,
	STICKER_BYTES,
	checkName,
	expandShortcodes,
	parseToken,
	type OfferedEmoji
} from '../logic/expressions';
import { noStatus, statusLine, statusParts, type StatusEmoji, type UserStatus } from '../logic/status';
import { applyIncoming, countedIn, markReadState, sumUnread, type ReadStates, mentionsUser } from '../logic/unread';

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

/** How many older pages are listed again after a break, to see edits and deletes. */
const REFRESH_PAGES = 5;

/** A message on its way: what is needed to send it again. */
interface Outgoing {
	files: File[];
	/** The finished uploads, at their file's place. */
	uploaded: (Attachment | undefined)[];
	content: string;
	replyTo?: Id;
	sticker?: Id;
	mentions: NewMessage['mentions'];
}

const AS_TEXT = 'An emoji was sent as text.';
/** `:name:` as typed: as `expandShortcodes` takes it, so not the `:30:` of a time. */
const SHORTCODE = /(?<![\p{L}\p{N}]):[a-z0-9_]{2,32}:/u;
/** The longest a message waits to learn of the emoji it names; then it goes as typed. */
const SHORTCODE_WAIT_MS = 3000;
const FULL = 'This community has all the emoji or stickers it can have. Delete one first.';
const USAGE_KEY = 'harmony.emoji-usage.';

export type Theme = 'dark' | 'light' | 'system';

/** The parts of a community, loaded and tried again each by itself. */
const PARTS = ['channels', 'members', 'commands', 'expressions'] as const;
type Part = (typeof PARTS)[number];
/** The pause before a failed load is tried again; it doubles up to the longest one. */
const RETRY_FIRST = 1000;
const RETRY_MAX = 60_000;
/** The server's refusal of an upload it no longer has, or that a message already took. */
const UPLOADS_GONE = /unattached blob|attachment_ids/i;
/** An answer that asking again does not change: the server's status, or one named in the text. */
function gone(e: unknown): boolean {
	const status = (e as { status?: number } | null)?.status;
	return status === 403 || status === 404 || /\((403|404)\)/.test(e instanceof Error ? e.message : '');
}
/** A server that keeps coming and going is listed again at most this often. */
const HOST_RELOAD_MS = 10_000;
/** How far the clocks of this device and a server may differ, and how many pages are searched
 * back for a message that may have arrived. */
const CLOCK_SKEW_MS = 5 * 60_000;
const SEARCH_PAGES = 10;
const domainOf = (fid: Id) => fid.split('@')[1] ?? '';

/** How many marks are kept for messages that are not shown yet. */
const MAX_MARKS = 10_000;
const worse = (a?: DeviceMark, b?: DeviceMark) => (a === 'unapproved' ? a : (b ?? a));

/** The events that change what is loaded of a community (`communityId`). */
const COMMUNITY_EVENTS = new Set<BackendEvent['type']>(['channel.deleted', 'community.changed', 'community.removed', 'commands.updated', 'expressions.changed']);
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

/** The channel was private when the user wrote and is not any more: nothing was sent. */
const channelOpened = (e: unknown): e is Error => e instanceof Error && e.name === 'ChannelOpened';

/** What a place says about somebody in it. */
type Mark = Pick<Member, 'persona' | 'nick'>;

/** What events did to the messages of a conversation while it is listed again. */
interface Touched {
	/** The message itself, with its text. */
	changed: Set<Id>;
	deleted: Set<Id>;
	/** Only its reactions. */
	reacted: Set<Id>;
	/** Only the mark for its device. */
	checked: Set<Id>;
}

export class AppState {
	ready = $state(false);
	/** The lists of the start are still on their way: what is not there yet is not missing. */
	filling = $state(false);
	/** Communities still loading at the start, with what arrived about each meanwhile. */
	private held = new SvelteMap<Id, BackendEvent[]>();
	/** Messages whose community is not in yet, by their id: whether it is muted and which roles the
	 * person has is not known, so what mentions and notifies waits. `counted`: the badge got the
	 * mention when the message arrived. */
	private unannounced = new Map<Id, { m: Message; counted: boolean }>();
	meId = $state<Id | null>(null);
	users = $state<Record<Id, User>>({});
	communities = $state<Community[]>([]);
	structure = $state<Record<Id, { categories: Category[]; channels: Channel[]; voice?: Channel[] }>>({});
	roster = $state<Record<Id, { roles: Role[]; members: Member[]; mentionEveryone?: boolean; myPersona?: string }>>({});
	/** The custom emoji and stickers of each community, and whether this account may manage them. */
	expressions = $state<Record<Id, Expressions>>({});
	/** The emoji usable in each conversation that was asked about (`usableEmoji`). */
	private usable = $state<Record<Id, EmojiGroup[]>>({});
	manageExpressions = $state<Record<Id, boolean>>({});
	/** What this account may do in each community (desktop `detail.perms`). */
	perms = $state<Record<Id, ModPerms>>({});
	/** Community management: dialogs, menus, channel order, permissions, roles, moderation. */
	manage = new ManageState(this);
	/** Notification settings, the rail, pinned channels, read receipts and DM privacy. */
	prefs = new PrefsState(this);
	/** Personas: the list, the choice of an identity and the renewal of their certificates. */
	personas = new PersonasState(this);
	/** Threads, forum posts and announcements. */
	threads = new ThreadState(this);
	/** Voice channels: the rooms in the channel list and this device's call. */
	voice = new VoiceUi(
		() => this.backend?.voice?.(),
		(fid, channel) => this.nameAt(channel, fid),
		() => this.meId ?? '',
		() => this.blocked,
		(channel) => {
			const dm = this.dm(channel);
			return dm && { group: dm.kind === 'group', name: this.dmTitle(dm) };
		}
	);
	/** The lanes beside the chat, and the extra chats in them. */
	lanes = new LaneState(this);
	/** Back and forward, the places opened last, quick search. */
	nav = new NavState(this);
	/** The installable app: the network, the install prompt, a new version waiting. */
	pwa = new Pwa();
	/** Which emoji this user uses (this device only), for the quick reactions and "Frequently used". */
	private usageTick = $state(0);
	emojiUsage = new EmojiUsage();
	/** The slash commands of the bots of each community. */
	commands = $state<Record<Id, BotCommand[]>>({});
	dms = $state<DirectConversation[]>([]);
	/** A message that was not sent (its channel is no longer private, or it was the first one and failed): for the input field. */
	returned = $state<{ conversationId: Id; nonce: string; text: string; replyTo?: Id; picks: ChannelPick[] } | null>(null);
	/** DMs with someone new that start with their first message (`logic/dm-draft.ts`). */
	drafts = $state<Record<Id, DirectConversation>>({});
	/** A draft that has started: the DM it became, for the page to move to. */
	draftStarted = $state<Record<Id, Id>>({});
	/** Message requests (harmony-chat §3.3.1). */
	dmRequests = $state<DmRequest[]>([]);
	/** Device approval: this device's state and the new sign-ins of others. */
	approvalUi = $state(initialApproval());
	/** Signed-out and lost devices and the backup after a loss; made in the constructor. */
	devices!: DevicesState;
	/** Whether the live connection is up; `null` before it first connected. */
	connected = $state<boolean | null>(null);
	conversations = $state<Record<Id, Conversation>>({});
	readStates = $state<ReadStates>({});
	/** The newest message that came in for each conversation, threads aside. */
	private newest = new Map<Id, Id>();
	sessions = $state<Session[]>([]);
	/** Why the session is over (the certificate lapsed, the server dropped it): sign in again. */
	sessionEnded = $state<string | null>(null);
	/** Another tab has the client: only the page saying so is shown. */
	elsewhere = $state(false);
	/** Where "Use it here" is. */
	take = $state<TakeState>('idle');
	/** Other servers that do not answer now, by host. */
	downHosts = $state<Record<string, boolean>>({});
	/** Communities that could not be loaded, by id: tried again by themselves. */
	loadFailed = $state<Record<Id, string>>({});
	/** A list of the start (communities, DMs, ...) failed: all of it is loaded again then. */
	private listsFailed = false;
	/** Servers whose connection was lost ('' is the home server): a later one that is not
	 * resumed missed things. */
	private lost = new Set<string>();
	private resyncing = false;
	/** Servers just listed because they answer again; true if they have to be once more. */
	private hostPauses = new Map<string, boolean>();
	/** Servers whose lists are to be loaded again. */
	private resyncHosts = new Set<string>();
	/** Conversations from before a break that have to be listed again, with the messages they held. */
	private stale = new Map<Id, { known: Set<Id> }>();
	/** The marks the client library told, by channel and message. */
	private marks = new SvelteMap<string, DeviceMark>();
	/** What events touched while a conversation is being listed again: newer than the list. */
	private refreshing = new Map<Id, Touched>();
	/** What failed and is tried again: conversations, parts of communities, thread lists. */
	private failedRefresh = new Set<Id>();
	private failedParts = new Map<Id, Set<Part>>();
	private failedThreads = new Set<Id>();
	private retryTimer: ReturnType<typeof setTimeout> | undefined;
	private retryDelay = RETRY_FIRST;
	private retrying = false;
	/** The error shown for a failed load, to take it away when the load worked. */
	private loadError: string | null = null;
	/** What was said when a conversation could not be loaded. */
	private openError: string | null = null;
	/** The status chosen on this device. `me.presence` is what others see, which another device
	 * can make different. */
	ownChoice = $state<Presence>('online');
	/** What presence events said; the member lists that come later do not know better. */
	private presenceSeen = new Map<Id, Presence>();
	/** What a message that is not yet confirmed needs to be sent again, by nonce. */
	private outbox = new Map<string, Outgoing>();
	/** Messages read late while their conversation was loading, by id. */
	private lateForPage = new Map<Id, Message>();
	/** What people wrote about themselves (custom status, activity), by user. */
	statuses = $state<Record<Id, UserStatus>>({});
	/** The profile page that is open (who, and which community's roles it shows). */
	/** The own profile and the question about it (harmony-chat §2.11.7); made with `devices`. */
	own!: OwnProfileState;
	profileOpen = $state<{ userId: Id; communityId?: Id; place?: Id; near?: Edges } | null>(null);
	/** "Mention" in the user menu: the composer adds `@name`; `n` makes each request new. */
	mentionRequest = $state<{ name: string; n: number } | null>(null);
	/** The "Set status" dialog is open. */
	statusOpen = $state(false);
	collapsed = $state<Record<Id, boolean>>({});
	replyTo = $state<Record<Id, Id | undefined>>({});
	/** The half-finished edits, by `conversation/message`: what is typed, and what was there. */
	edits = $state<Record<string, { draft: string; original: string; picks: ChannelPick[] }>>({});
	/** Conversation the user is looking at, for unread bookkeeping. */
	activeId = $state<Id | null>(null);
	/** Conversations shown beside the main one (an open thread, extra lanes), counted by view. */
	private watching = $state<Record<Id, number>>({});
	theme = $state<Theme>('dark');
	navOpen = $state(false);
	/** A community was picked in the drawer: it stays open over the page, to pick a channel in. */
	keepNav = false;
	/** A new account: nothing to list and no community to open (not known after a failed load). */
	get empty(): boolean {
		return !this.filling && !this.communities.length && !this.listedDms.length && !this.error;
	}
	/** Whether a community may still be on its way, so that nothing of it is called missing. */
	arriving(communityId: Id): boolean {
		return (this.filling || this.held.has(communityId)) && !(this.structure[communityId] && this.roster[communityId]);
	}
	/** A message request waits for an answer (the quiet mark on the messages icon). */
	get requestWaiting(): boolean {
		return this.dmRequests.some((r) => !r.ignored);
	}
	/** Something waits outside the conversation that is open: a message request, an unread DM or a
	 * mention in a channel, muted ones as the rail counts them. */
	waitsElsewhere(open: Id | undefined): boolean {
		if (this.requestWaiting) return true;
		if (this.listedDms.some((d) => d.id !== open && this.unreadFor(d.id).unread > 0)) return true;
		return this.communities.some((c) => this.structure[c.id]?.channels.some((ch) => ch.id !== open && this.unreadFor(ch.id).mentions > 0));
	}
	/** Who the sender of a message request still waits for, or `null`. */
	requestNoteOf(conversationId: Id): string | null {
		const pending = this.dm(conversationId)?.pending ?? [];
		const left = this.notAsked[conversationId] ?? [];
		return requestNote(pending.filter((p) => p !== this.meId && !left.includes(p)).map((p) => this.shownIn(conversationId, p).name));
	}

	/** Who of a new group has had no request, by conversation, as long as the app runs. */
	notAsked = $state<Record<Id, Id[]>>({});

	private stillNotAsked(conversationId: Id): Id[] {
		const pending = this.dm(conversationId)?.pending ?? [];
		return (this.notAsked[conversationId] ?? []).filter((p) => pending.includes(p));
	}

	notAskedOf(conversationId: Id): string | null {
		return notAskedLine(this.stillNotAsked(conversationId).map((p) => this.shownIn(conversationId, p).name));
	}

	async askAgain(conversationId: Id): Promise<void> {
		const failed: Id[] = [];
		for (const userId of this.stillNotAsked(conversationId)) {
			await this.backend.askAgain(conversationId, userId).catch(() => failed.push(userId));
		}
		this.notAsked[conversationId] = failed;
		if (failed.length) this.note(notAskedNote(failed.map((id) => this.shownIn(conversationId, id).name)));
	}
	/** "Write to somebody" is open, with this in its address field. */
	writing = $state<string | null>(null);
	/** "Create a community" or "Join with an invite" was asked for. */
	railAsk = $state<'create' | 'join' | null>(null);
	/** On a phone: what the navigation drawer shows, a community's channels or the direct messages. */
	navTab = $state<'servers' | 'messages'>('servers');
	/** On a phone: the thread list or the search covering the chat (null: the chat itself). */
	phoneView = $state<'threads' | 'search' | null>(null);
	/** On a phone: the on-screen keyboard is open. */
	keyboardOpen = $state(false);
	/** On a phone: opens the drawer on what the screen belongs to, and takes the keyboard away. */
	openNav(dm: boolean): void {
		(globalThis.document?.activeElement as HTMLElement | null | undefined)?.blur();
		this.navTab = dm ? 'messages' : 'servers';
		this.navOpen = true;
	}
	error = $state<string | null>(null);
	/** The message of `error` that is not a failure (it stays a shorter time), and its button. */
	noted = $state<{ text: string; action?: { label: string; href: string } } | null>(null);

	/** A text field asked for: its conversation's composer takes the focus. `channel`: only
	 * because it was opened, so no keyboard comes up on a phone. */
	fieldRequest = $state<{ id: Id; why: 'channel' | 'asked' } | null>(null);

	note(text: string, action?: { label: string; href: string }) {
		this.noted = { text, ...(action && { action }) };
		this.error = text;
	}

	/** Says why there is no persona to choose, with the way to where one is made. */
	noPersonas() {
		this.note(NO_PERSONAS_TEXT, { label: 'Open Settings', href: '/settings#personas' });
	}

	/** The community the screen is at (set by the layout), to leave it when it is taken away. */
	shownCommunity: Id | null = null;
	/** Counts up when the screen's community is gone: the layout goes to the start page. */
	goHome = $state(0);
	/** The community "Leave community" asks about. */
	leaveAsk = $state<Id | null>(null);
	/** The person "Block" asks about. */
	blockAsk = $state<Id | null>(null);
	/** Where it was asked from: the question names them as shown there. */
	private blockPlace = $state<Id | undefined>(undefined);
	blocked = $state<Id[]>([]);
	/** Counts the blocks and unblocks made here: a list read before one is out of date. */
	private blocksRev = 0;
	private blocksFailed = false;
	private tick = $state(0);
	/** Bumped when who can read a channel may have changed, so an open list asks again. */
	readersRev = $state(0);
	/** The message the user is asked to confirm deleting. */
	deleting = $state<{ conversationId: Id; messageId: Id } | null>(null);
	/** Pinned messages by conversation, newest pin first (loaded when it opens). */
	pins = $state<Record<Id, Pin[]>>({});
	/** How the people of a group DM changed: lines in its chat. */
	participantChanges = $state<Record<Id, ParticipantChange[]>>({});
	/** The texts of accepted message requests, until their messages can be read. */
	requestTexts = $state<Record<Id, RequestText[]>>({});
	/** The chats in which nothing can be sent, and why (`loadHold`). */
	holds = $state<Record<Id, Held | null>>({});
	/** Who reacted, by `message emoji`, once asked. */
	private reactors = $state<Record<string, Id[]>>({});
	private asking = new Set<string>();
	/** Attachment previews and saves; `filesTick` makes the views follow. */
	private files = new Files();
	private filesTick = $state(0);
	private pictureCache = new PictureCache();
	private pictureUrls = $state<Record<string, string>>({});
	/** The URL of each emoji picture that came with a message, by digest: every message has its own
	 * upload of the same file, and one copy of it is enough. */
	private emojiByDigest = new Map<string, Promise<string | null>>();
	/** Bumped when pictures are forgotten, so a picture that had none asks again. */
	private pictureEpoch = $state(0);

	private typing = new TypingTracker(TYPING_TIMEOUT);
	private throttle = new TypingThrottle(TYPING_SEND_INTERVAL);
	private unsubscribe?: () => void;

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
		this.backend.watchTab((value) => (this.elsewhere = value));
		this.backend.watchTake((state) => (this.take = state));
		this.backend.onUnsent(() => this.unsentCounts());
		this.backend.watchStuck((trace) => this.rescue(trace));
		const before = takeTrace(() => sessionStorage);
		if (before) console.warn('Harmony had stopped and loaded itself again:', before);
		this.approval = new ApprovalFlow(this.backend, this.approvalUi, (text) => (this.error = text), (ids) => this.chatNames(ids));
		this.own = new OwnProfileState(this.backend, (now, before) => this.ownChanged(now, before), () => this.meId);
		this.devices = new DevicesState(this.backend, {
			me: () => this.meId,
			ended: () => this.sessionEnded,
			sessions: () => this.sessions,
			approved: () => this.approvalUi.state === 'approved',
			reloadSessions: () => this.loadSessions()
		});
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
			this.error = this.backend.takeNote?.() ?? this.error;
			this.sessionEnded = auth.ended ?? null;
			this.devices.signedOut = auth.signedOut ?? null;
			if (auth.authenticated && auth.user) await this.signedIn(auth.user);
		} catch (e) {
			this.error = `Could not start: ${plainText(e)}`;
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
		this.sessionEnded = null;
		this.devices.signedOut = null;
		this.adopt(user);
		if (this.meId !== user.id) this.own.reset();
		this.meId = user.id;
		this.takeBack(user.id);
		// The choice made on this device, which the client was started with.
		const status = readOwnStatus(user.id);
		this.users[user.id].presence = status;
		this.ownChoice = status;
		this.presenceSeen.set(user.id, status);
		this.voice.readRings();
		this.emojiUsage = EmojiUsage.parse(readPref(USAGE_KEY + user.id));
		this.usageTick++;
		if (this.meId) this.nav.load(this.meId);
		// The frame shows once the device's approval is known; the lists fill in.
		this.filling = true;
		await this.loadAll();
	}

	private async loadAll() {
		// Listen before loading, so that nothing is missed. What arrives meanwhile is applied to
		// what was loaded, also when a part of it failed.
		const me = this.meId;
		let queue: BackendEvent[] | null = [];
		this.unsubscribe?.();
		this.unsubscribe = this.backend.subscribe((e) => (queue ? queue.push(e) : this.takeEvent(e)));
		/** The lists are in, or will not come: what waited for them is applied. */
		const release = () => {
			const early = queue;
			queue = null;
			if (!early || this.meId !== me) return;
			for (const e of early) this.takeEvent(e);
			this.filling = false;
			void this.devices.load();
		};
		try {
			await this.loadLists(release);
		} finally {
			release();
			if (this.meId === me) this.filling = false;
		}
		if (this.meId === me) void this.syncPush();
		// The library says it too, but maybe before anybody listened.
		if (this.meId === me) void this.own.load().catch(() => {});
	}

	/** An event, unless it is about a community that is still loading: then once that one is in. */
	private takeEvent(e: BackendEvent) {
		const community = e.type === 'channel.created' ? e.channel.communityId : COMMUNITY_EVENTS.has(e.type) ? (e as { communityId: Id }).communityId : undefined;
		const waiting = community ? this.held.get(community) : undefined;
		if (waiting) waiting.push(e);
		else this.handleEvent(e);
	}

	/** `listed`, at the start: called once the lists are in, before the communities all are. */
	private async loadLists(listed?: () => void) {
		const me = this.meId;
		const gone = () => this.meId !== me;
		// Asked for all at once. Blocks and read states are there before anything is listed, and so
		// before what arrived meanwhile is applied.
		const marks = Promise.all([this.tried(this.backend.getReadStates()), this.loadBlocks()]);
		const list = this.tried(this.backend.listCommunities());
		const dms = this.tried(this.backend.listDirectConversations());
		const requests = this.backend.listDmRequests().catch(() => [] as DmRequest[]);
		// Only the status is waited for: the sign-ins and the backup fill in.
		const approval = new Promise<void>((known) => void this.tried(this.approval.load(known)).then(() => known())).then(() => {
			// A device that waits for approval must not see the app's frame first.
			if (!gone()) this.ready = true;
		});
		const communities = (async () => {
			const [found, [reads]] = await Promise.all([list, marks]);
			if (gone()) return undefined;
			if (reads) this.readStates = Object.fromEntries(reads.map((r) => [r.conversationId, r]));
			if (found) await this.takeCommunities(found);
			return found;
		})();
		// After the communities, which say what servers are down; not after what is loaded of them.
		const direct = (async () => {
			await communities;
			const [found, asked] = await Promise.all([dms, requests]);
			if (gone()) return;
			if (found) this.takeDms(found);
			this.dmRequests = asked;
		})();
		// Settings are in before what arrived is applied: a muted place does not notify.
		const settings = communities.then((found) => (gone() ? undefined : this.loadPrefs(!!found)));
		// Channel lists are needed for the unread badges on the community rail. A community's server
		// may be slow to answer: only what concerns that community waits for it.
		const each = communities.then(() => {
			if (gone()) return;
			const wanted = this.communities.filter((c) => !this.unavailable(c.id));
			if (listed) for (const c of wanted) this.held.set(c.id, []);
			return Promise.all(
				wanted.map(async (c) => {
					await this.tryCommunity(c.id);
					const waiting = this.held.get(c.id);
					this.held.delete(c.id);
					if (gone()) return;
					for (const e of waiting ?? []) this.handleEvent(e);
					this.announce();
					this.lanes.prune(c.id);
				})
			);
		});
		await Promise.all([direct, settings, approval]);
		if (gone()) return;
		listed?.();
		void this.loadOwnStatus();
		this.personas.startRenewal();
		if (this.meId) this.lanes.load(this.meId);
		await each;
	}

	/** A part of the loading that may fail without stopping the rest; it is tried again later. */
	private async tried<T>(load: Promise<T>): Promise<T | undefined> {
		try {
			return await load;
		} catch (e) {
			if (!this.listsFailed) this.freshFailure();
			this.listsFailed = true;
			this.failed(`Could not load everything: ${plainText(e)}`);
			return undefined;
		}
	}

	/** A failure of a kind that had none: it does not wait as long as the older ones. */
	private freshFailure() {
		if (!this.retrying) this.stopRetrying();
	}

	private failed(text: string) {
		this.loadError = this.error = text;
		this.scheduleRetry();
	}

	private async loadPrefs(communitiesKnown: boolean) {
		if (!(await this.prefs.load(communitiesKnown))) this.failed('Could not load your settings. They are loaded again by themselves.');
	}

	private takeDms(dms: { conversations: DirectConversation[]; users: User[] }) {
		// The list leaves out what a server that does not answer keeps.
		const kept = this.dms.filter((d) => !dms.conversations.some((x) => x.id === d.id) && this.keptOn(d, (h) => !!this.downHosts[h]));
		this.dms.forEach((d) => this.keepSeenDm(d));
		this.dms = [...dms.conversations, ...kept];
		this.dmsChanged();
		for (const u of dms.users) this.adopt(u);
	}

	/** Whether a DM is kept by a server that `is` picks. Without word of it, a server of one of
	 * its people is taken. */
	private keptOn(dm: DirectConversation, is: (host: string) => boolean): boolean {
		return dm.host ? is(dm.host) : dm.memberIds.some((m) => is(domainOf(m)));
	}

	/** The other server that keeps a community; '' for the home server. */
	private hostOfCommunity(id: Id | undefined): string {
		const host = this.communities.find((c) => c.id === id)?.host;
		return host && host !== domainOf(this.meId ?? '') ? host : '';
	}

	/** The other servers that keep a community of the person's. */
	get connectedHosts(): Set<string> {
		return new Set(this.communities.map((c) => this.hostOfCommunity(c.id).toLowerCase()).filter(Boolean));
	}

	/** The community of an invite (`host`: its server, when not the own one), if the person is in it. */
	memberOf(communityId: Id | undefined, host: string | null): Community | undefined {
		return this.communities.find((c) => c.id === communityId && this.hostOfCommunity(c.id).toLowerCase() === (host ?? ''));
	}

	/** The previews of the invite links in messages. */
	invites = new InviteCache((code, host) => this.backend.getInvite(code, host));

	/** The invites a message links to. */
	invitesIn(text: string): InviteRef[] {
		return inviteLinks(this.markdown(text), [location.host, domainOf(this.meId ?? '')]);
	}

	/** Whether the conversation still waits for this person's answer to a message request. */
	isRequest(conversationId: Id): boolean {
		return !!this.dm(conversationId)?.request || this.dmRequests.some((r) => r.conversationId === conversationId);
	}

	/** The server of a community that does not answer now. */
	unavailable(communityId: Id): string | undefined {
		const host = this.hostOfCommunity(communityId);
		return this.downHosts[host] ? host : undefined;
	}

	/** What to say about a community whose server does not answer. */
	unreachableNote(communityId: Id): string | undefined {
		const host = this.unavailable(communityId);
		return host && `The server ${host} is not answering. This community comes back by itself.`;
	}

	/** Takes over a list of communities. It leaves out those of servers that do not answer: they
	 * stay as they were, and ones not seen yet are shown by the name of their server. */
	private async takeCommunities(listed: Community[]) {
		const unreached = await this.backend.unavailableHosts().catch(() => []);
		for (const u of unreached) this.downHosts[u.host] = true;
		const ids = new Set(listed.map((c) => c.id));
		const kept: Community[] = [];
		for (const c of this.communities) {
			if (ids.has(c.id)) continue;
			if (this.unavailable(c.id)) {
				kept.push(c);
				continue;
			}
			delete this.structure[c.id];
			delete this.roster[c.id];
			delete this.loadFailed[c.id];
			this.failedParts.delete(c.id);
			// Gone while nobody told: the reason is not known.
			if (this.shownCommunity === c.id) {
				this.shownCommunity = null;
				this.goHome++;
				this.error = `You are no longer in ${c.name}`;
			}
		}
		this.communities = [...listed, ...kept];
		for (const u of unreached) this.addUnreached(u.host, u.communityIds);
	}

	private addUnreached(host: string, ids: Id[]) {
		const unknown = ids.filter((id) => !this.communities.some((c) => c.id === id));
		if (unknown.length === 0) return;
		this.communities = [...this.communities, ...unknown.map((id) => ({ id, name: `Community on ${host}`, ownerId: '', host }))];
	}

	/** Loads a community; what fails is noted and tried again. */
	private async tryCommunity(id: Id): Promise<void> {
		await this.loadCommunity(id, [...(this.failedParts.get(id) ?? PARTS)]);
	}

	// --- trying again ------------------------------------------------------

	private pending(): boolean {
		return (
			this.listsFailed ||
			this.blocksFailed ||
			[...this.failedParts.keys()].some((id) => !this.unavailable(id)) ||
			this.failedThreads.size > 0 ||
			this.prefs.loadFailed ||
			[...this.failedRefresh].some((id) => this.isWatched(id))
		);
	}

	private scheduleRetry() {
		if (this.retryTimer || !this.meId) return;
		this.retryTimer = setTimeout(() => {
			this.retryTimer = undefined;
			void this.retryFailed();
		}, this.retryDelay);
		this.retryDelay = Math.min(this.retryDelay * 2, RETRY_MAX);
	}

	private stopRetrying() {
		clearTimeout(this.retryTimer);
		this.retryTimer = undefined;
		this.retryDelay = RETRY_FIRST;
	}

	/** What failed to load is tried again: after a pause, and on a connection. */
	private async retryFailed() {
		if (this.retrying) return;
		this.retrying = true;
		try {
			if (this.listsFailed) {
				this.listsFailed = false;
				await this.loadLists();
			} else {
				const down = (id: Id) => !!this.unavailable(id);
				await Promise.all([...this.failedParts.keys()].filter((id) => !down(id)).map((id) => this.tryCommunity(id)));
				if (this.prefs.loadFailed) await this.loadPrefs(true);
				if (this.blocksFailed) await this.loadBlocks();
			}
			await Promise.all([...this.failedThreads].map((id) => this.reloadThreads(id)));
			await Promise.all([...this.stale.keys()].filter((id) => this.isWatched(id)).map((id) => this.refresh(id)));
		} finally {
			this.retrying = false;
		}
		if (this.pending()) this.scheduleRetry();
		else this.recovered();
	}

	private recovered() {
		this.stopRetrying();
		if (this.error === this.loadError) this.error = null;
		this.loadError = null;
	}

	// --- reconnecting ------------------------------------------------------

	/** Whether a conversation may have missed something when the server `host` ('' for the home
	 * server) was away. */
	private belongs(conversationId: Id, host: string): boolean {
		const community = this.communityOf(conversationId);
		if (community) return this.hostOfCommunity(community) === host;
		const dm = this.dm(conversationId);
		return !host || (!!dm && this.keptOn(dm, (h) => h === host));
	}

	/** After a connection that was not resumed nothing was told of the break: what that server
	 * keeps is loaded again, the conversations in view at once. */
	private resync(host: string) {
		for (const [id, conv] of Object.entries(this.conversations)) {
			if (isDraft(id) || (!conv.loaded && !conv.loading) || !this.belongs(id, host)) continue;
			this.markStale(id);
		}
		this.reactors = {};
		// Who is online is told again by the server (`ready`, the focus); the rest is offline. People
		// of a server that stayed connected keep what it said.
		const others = new Set(this.communities.map((c) => this.hostOfCommunity(c.id)).filter((h) => h && h !== host && !this.downHosts[h]));
		for (const u of Object.values(this.users)) {
			if (u.id === this.meId || (host ? domainOf(u.id) !== host : others.has(domainOf(u.id)))) continue;
			u.presence = 'offline';
			this.presenceSeen.delete(u.id);
		}
		if (!host) this.prefs.outdated();
		for (const id of this.stale.keys()) if (this.isWatched(id)) void this.refresh(id);
		void this.reload(host);
	}

	/** A new entry each time: a listing that is under way then knows to go again. */
	private markStale(id: Id) {
		const known =
			this.stale.get(id)?.known ?? new Set(this.conversations[id]?.messages.filter((m) => !m.id.startsWith('pending:')).map((m) => m.id));
		this.stale.set(id, { known });
	}

	/** Lists a server's things again, at once or, if that was just done, a while after it. */
	private reloadHost(host: string) {
		if (this.hostPauses.has(host)) {
			this.hostPauses.set(host, true);
			return;
		}
		this.hostPauses.set(host, false);
		void this.reload(host);
		setTimeout(() => {
			const again = this.hostPauses.get(host);
			this.hostPauses.delete(host);
			if (again && !this.downHosts[host]) this.reloadHost(host);
		}, HOST_RELOAD_MS);
	}

	/** The lists of a resync, one at a time however often it is asked. */
	private async reload(host: string) {
		this.resyncHosts.add(host);
		if (this.resyncing) return;
		this.resyncing = true;
		try {
			while (this.resyncHosts.size > 0) {
				const hosts = new Set(this.resyncHosts);
				this.resyncHosts.clear();
				const home = hosts.has('');
				// Where the stale conversations are, before the channel lists change.
				const places = new Map([...this.stale.keys()].map((id) => [id, this.communityOf(id)]));
				const [communities, dms, requests] = await Promise.all([
					this.tried(this.backend.listCommunities()),
					this.tried(this.backend.listDirectConversations()),
					this.backend.listDmRequests().catch(() => this.dmRequests)
				]);
				if (communities) {
					await this.takeCommunities(communities);
					this.prefs.syncRail();
				}
				if (home) await this.loadPrefs(!!communities);
				if (dms) this.takeDms(dms);
				this.dmRequests = requests;
				const affected = this.communities.filter(
					(c) => !this.unavailable(c.id) && (hosts.has(this.hostOfCommunity(c.id)) || !this.structure[c.id])
				);
				await Promise.all(affected.map((c) => this.loadCommunity(c.id)));
				this.dropGone(places);
				const channels = affected.flatMap((c) => this.structure[c.id]?.channels ?? []);
				await Promise.all(channels.filter((ch) => this.threads.list.loaded(ch.id)).map((ch) => this.reloadThreads(ch.id)));
				await this.refreshReads();
				this.openUnloaded();
			}
		} finally {
			this.resyncing = false;
		}
		if (!this.pending()) this.recovered();
	}

	/** The list changed by no event of its own: a move brought communities along. */
	reloadCommunities(): void {
		void this.reload('');
	}

	/** Loads the conversations in view that could not be loaded when they were opened. */
	private openUnloaded() {
		for (const id of new Set([this.activeId, ...Object.keys(this.watching)])) {
			const conv = id ? this.conversations[id] : undefined;
			if (id && conv && !conv.loaded && !conv.loading) void this.open(id, true);
		}
	}

	/** Forgets conversations whose channel is gone from the reloaded lists. */
	private dropGone(places: Map<Id, Id | undefined>) {
		for (const [id, community] of places) {
			if (!community || this.failedParts.get(community)?.has('channels') || this.unavailable(community)) continue;
			const channel = this.threads.list.find(id)?.channelId ?? id;
			if (this.structure[community]?.channels.some((c) => c.id === channel)) continue;
			this.stale.delete(id);
			this.failedRefresh.delete(id);
			delete this.conversations[id];
		}
	}

	private async reloadThreads(channel: Id) {
		if (await this.threads.load(channel, true)) this.failedThreads.delete(channel);
		else {
			if (this.failedThreads.size === 0) this.freshFailure();
			this.failedThreads.add(channel);
			this.scheduleRetry();
		}
	}

	/** Lists a conversation again after a break. What was there stays where it still is; if more
	 * than a page was missed it starts from the newest page, and older ones are loaded by
	 * scrolling up, so that there is never a hole. */
	private async refresh(id: Id): Promise<void> {
		const entry = this.stale.get(id);
		const conv = this.conversations[id];
		if (!entry || !conv || conv.loading || this.refreshing.has(id)) return;
		const touched: Touched = { changed: new Set(), deleted: new Set(), reacted: new Set(), checked: new Set() };
		this.refreshing.set(id, touched);
		conv.loading = true;
		const confirmed = (m: Message) => !m.id.startsWith('pending:');
		let hole = false;
		try {
			const last = conv.messages.findLast(confirmed);
			let page =
				conv.hasNewer && last
					? await this.backend.getMessages(id, { around: last.id, limit: PAGE_SIZE })
					: await this.backend.getMessages(id, { limit: PAGE_SIZE });
			// The message the view was jumped to may be gone, and everything around it.
			if (conv.hasNewer && page.messages.length === 0) page = await this.backend.getMessages(id, { limit: PAGE_SIZE });
			let fetched = page.messages;
			let hasMore = page.hasMore;
			const overlap = fetched.some((m) => entry.known.has(m.id));
			hole = !overlap && entry.known.size > 0;
			// Edits and deletes of what was loaded before: list as far back as it went.
			const oldest = conv.messages.find(confirmed);
			for (let i = 0; overlap && oldest && hasMore && i < REFRESH_PAGES && compareMessages(fetched[0], oldest) > 0; i++) {
				const older = await this.backend.getMessages(id, { limit: PAGE_SIZE, before: fetched[0].id });
				if (older.messages.length === 0) break;
				fetched = mergeOlder(fetched, older.messages);
				hasMore = older.hasMore;
			}
			// A jump to a message replaced the list meanwhile: it stands.
			if (!this.stale.has(id)) return;
			// What events said while listing is newer than the list.
			const live = new Map(conv.messages.map((m) => [m.id, m]));
			// A change to a message the view does not hold (after a jump) is not here to be taken.
			if (fetched.some((m) => touched.changed.has(m.id) && !live.has(m.id))) this.markStale(id);
			fetched = fetched.flatMap((m) => {
				if (touched.deleted.has(m.id)) return [];
				const shown = live.get(m.id);
				if (!shown) return [m];
				// One that was read late may be shown without an edit made during the break. An edit is
				// never undone, so then the page is the newer one.
				const missedEdit = m.editedAt !== undefined && shown.editedAt === undefined;
				if (touched.changed.has(m.id) && !missedEdit) return [shown];
				// Only a part of it changed: the text here may be older than the listed one. The mark may
				// be for either text, so the list is asked again if it says something else.
				if (touched.checked.has(m.id) && shown.device !== m.device) this.markStale(id);
				return [touched.reacted.has(m.id) ? { ...m, reactions: shown.reactions } : m];
			});
			const newest = fetched.at(-1);
			const listed = new Set(fetched.map((m) => m.id));
			const nonces = new Set(fetched.flatMap((m) => (m.nonce ? [m.nonce] : [])));
			// Kept besides the list: what is not sent yet, and what arrived while listing.
			const kept = conv.messages.filter((m) =>
				confirmed(m)
					? !listed.has(m.id) && !entry.known.has(m.id) && (!newest || compareMessages(m, newest) > 0)
					: !(m.nonce && nonces.has(m.nonce))
			);
			this.learnAuthors(fetched);
			conv.messages = mergeOlder(kept, fetched);
			conv.hasMore = hasMore;
			conv.hasNewer = page.hasMoreAfter ?? false;
			conv.loaded = true;
			if (this.stale.get(id) === entry) this.stale.delete(id);
			this.failedRefresh.delete(id);
			for (const nonce of nonces) this.outbox.delete(nonce);
		} catch (e) {
			// Given up meanwhile (a jump, or the channel is gone).
			if (!this.stale.has(id)) return;
			// Gone, or no longer to be seen: asking again does not help.
			if (gone(e)) {
				this.stale.delete(id);
				this.failedRefresh.delete(id);
				return;
			}
			if (this.failedRefresh.size === 0) this.freshFailure();
			this.failedRefresh.add(id);
			this.failed(`Could not load the messages again: ${plainText(e)}`);
			return;
		} finally {
			conv.loading = false;
			this.refreshing.delete(id);
		}
		if (this.stale.has(id)) return this.refresh(id);
		if (!this.pending()) this.recovered();
		// After a hole the missed messages are not all seen: they stay unread until looked at.
		if (!hole && this.isWatched(id)) this.markConversationRead(id);
		void this.loadPins(id);
		this.startPreviews(id);
	}

	/** Loads the parts of a community, each by itself: one that fails keeps what was there and is
	 * tried again. */
	async loadCommunity(id: Id, parts: readonly Part[] = PARTS): Promise<void> {
		const load: Record<Part, () => Promise<void>> = {
			channels: async () => {
				this.structure[id] = await this.backend.listChannels(id);
			},
			members: async () => {
				const members = await this.backend.listMembers(id);
				this.keepSeen(id, this.roster[id]?.members ?? []);
				this.roster[id] = { roles: members.roles, members: members.members, mentionEveryone: members.mentionEveryone, myPersona: members.myPersona };
				this.manageExpressions[id] = !!members.manageExpressions;
				if (members.perms) this.perms[id] = members.perms;
				for (const u of members.users) this.adopt(u);
			},
			commands: async () => {
				this.commands[id] = await this.backend.listCommands(id);
			},
			expressions: async () => {
				this.expressions[id] = await this.backend.listExpressions(id);
			}
		};
		const done = await Promise.allSettled(parts.map((p) => load[p]()));
		const failed = new Set(this.failedParts.get(id));
		let why = this.loadFailed[id];
		done.forEach((r, i) => {
			if (r.status === 'fulfilled') failed.delete(parts[i]);
			else {
				why = plainText(r.reason);
				// What is gone or not to be seen is not asked for again.
				if (gone(r.reason)) failed.delete(parts[i]);
				else failed.add(parts[i]);
			}
		});
		if (failed.size > 0) {
			if (this.failedParts.size === 0) this.freshFailure();
			this.failedParts.set(id, failed);
			this.scheduleRetry();
		} else this.failedParts.delete(id);
		// Without commands or emoji the community still works: nothing is said about those.
		const broken = done.some((r, i) => r.status === 'rejected' && (parts[i] === 'channels' || parts[i] === 'members'));
		if (broken || failed.has('channels') || failed.has('members')) this.loadFailed[id] = why;
		else delete this.loadFailed[id];
	}

	async login(returnTo?: string) {
		await this.backend.startLogin(returnTo);
		await this.completeSignIn();
	}

	/** Takes over a session that was just made (the redirect's, or an approved device's). */
	async completeSignIn() {
		const auth = await this.backend.getAuthStatus();
		if (auth.user) await this.signedIn(auth.user);
	}

	/** A DM on a server not yet covered needs its push registration: re-sync when the DM set changes. */
	private dmTrigger = dmPushTrigger(() => {
		// The end of the start's loading syncs by itself, with the settings in.
		if (!this.filling) void this.syncPush();
	});
	private dmsChanged() {
		this.dmTrigger.dmsChanged(this.dms.filter((d) => !d.draft).map((d) => d.id));
	}

	/** With push on, keeps one registration per server where something is not muted (a no-op with push off). */
	async syncPush() {
		try {
			if ((await pushStatus(browserPush(this.backend))) !== 'on') return;
			await syncHostPush(browserHostPush(this.backend), await this.backend.pushTargets());
		} catch {
			// Retried at the next change.
		}
	}

	async logout() {
		dropKept(() => sessionStorage);
		drafts.clear();
		const key = await this.backend.logout(async () => {
			// While the session still works: delete this device's push registration.
			await closeShown().catch(() => {});
			await syncHostPush(browserHostPush(this.backend), []).catch(() => {});
			await disablePush(browserPush(this.backend)).catch(() => {});
		});
		// One that was being read when the keys went.
		await closeShown().catch(() => {});
		await clearTold().catch(() => {});
		this.unsubscribe?.();
		if (this.meId) clearOwnStatus(this.meId);
		this.meId = null;
		this.own.reset();
		this.sessionEnded = null;
		this.blocked = [];
		this.invites.clear();
		this.blocksFailed = false;
		this.stopRetrying();
		this.outbox.clear();
		this.stale.clear();
		this.failedRefresh.clear();
		this.failedParts.clear();
		this.failedThreads.clear();
		this.marks.clear();
		this.presenceSeen.clear();
		this.lost.clear();
		this.hostPauses.clear();
		this.listsFailed = false;
		this.loadFailed = {};
		this.downHosts = {};
		this.conversations = {};
		this.communities = [];
		this.held.clear();
		this.unannounced.clear();
		this.filling = false;
		this.usable = {};
		this.releasePictures();
		this.prefs.stop();
		this.prefs = new PrefsState(this);
		this.personas.stopRenewal();
		this.personas = new PersonasState(this);
		this.dms = [];
		this.unseen.clear();
		this.seen.clear();
		this.dmRequests = [];
		this.requestTexts = {};
		this.notAsked = {};
		this.statuses = {};
		this.devices.reset();
		this.approval.stopComparing();
		this.approvalUi = initialApproval();
		this.approval = new ApprovalFlow(this.backend, this.approvalUi, (text) => (this.error = text), (ids) => this.chatNames(ids));
		// Said on the sign-in page: nobody tries again once the keys here are gone.
		this.error = logoutText(key) || this.error;
		this.backend.leavePage?.(this.error ?? '');
	}

	// --- lookups ---------------------------------------------------------

	/** The name and picture of a person in a place (a community or a conversation): their
	 * persona there, or their account. */
	shownIn(place: Id | null | undefined, userId: Id): Shown {
		const base = { id: userId, displayName: this.userName(userId) };
		if (!place) return shownAs(base, undefined);
		const there = this.markOf(place, userId);
		// Not (yet) known to be there: the account may be just what a persona hides.
		if (!there && userId !== this.meId) return shownByAddress(userId);
		return shownAs(base, there?.persona, there?.nick);
	}

	/** Who a message is from: the name shown where it stands (`shownAt`), or a webhook's own,
	 * marked so that it cannot pass for a person. */
	writerName(m: Message): string {
		return m.webhook ? `${m.webhook} (webhook)` : this.nameAt(m.conversationId, m.authorId);
	}

	/** Who a message the search found is from, named as the message itself is where it stands. */
	hitName(conversationId: Id, m: Message): string {
		return m.webhook ? this.writerName(m) : this.shownAt(conversationId, m.authorId).name;
	}

	/** The place a conversation belongs to: its community, or the conversation itself for a DM. */
	placeOf(conversationId: Id): Id {
		if (this.dm(conversationId)) return conversationId;
		return this.communityOf(conversationId) ?? conversationId;
	}

	/** What a person shows in a conversation (their persona there, or their account). */
	shownAt(conversationId: Id, userId: Id): Shown {
		return this.shownIn(this.placeOf(conversationId), userId);
	}

	/** The name alone of `shownAt`: for every line about a person inside a conversation. */
	nameAt(conversationId: Id, userId: Id): string {
		return this.shownAt(conversationId, userId).name;
	}

	/** The persona a person presents in a place (a community or a conversation), if any. */
	personaIn(place: Id | null | undefined, userId: Id): PersonaMark | undefined {
		return place ? this.markOf(place, userId)?.persona : undefined;
	}

	/** The persona and nick of somebody in a place, as they are or as last seen; `undefined` if
	 * nothing is known of them there. */
	private markOf(place: Id, userId: Id): Mark | undefined {
		const member = this.roster[place]?.members.find((m) => m.userId === userId);
		if (member) return member;
		const dm = this.dm(place);
		// Of two, the other one is always there.
		if (dm && (dm.kind === 'dm' || dm.memberIds.includes(userId))) return { persona: dm.personas?.[userId] };
		return this.seen.get(place)?.get(userId);
	}

	/** What was last seen of people in places they may have left since. Not state: it is written
	 * just before the members or a conversation change, and that redraws. */
	private seen = new Map<Id, Map<Id, Mark>>();

	private keepSeen(place: Id, members: (Mark & { userId: Id })[]) {
		const seen = this.seen.get(place) ?? new Map<Id, Mark>();
		for (const m of members) seen.set(m.userId, { persona: m.persona, nick: m.nick });
		this.seen.set(place, seen);
	}

	private keepSeenDm(dm: DirectConversation) {
		this.keepSeen(dm.id, dm.memberIds.map((userId) => ({ userId, persona: dm.personas?.[userId] })));
	}

	/** Loads the personas shown in the places again (after one changed or was deleted). */
	async refreshPersonas(): Promise<void> {
		await Promise.all(this.communities.map((c) => this.loadCommunity(c.id)));
		const dms = await this.backend.listDirectConversations();
		this.dms.forEach((d) => this.keepSeenDm(d));
		this.dms = dms.conversations;
		this.dmsChanged();
	}

	async setCommunityPersona(id: Id, pid: string | null): Promise<void> {
		await this.backend.setCommunityPersona(id, pid);
		await this.loadCommunity(id);
	}

	async setDmPersona(id: Id, pid: string | null): Promise<void> {
		await this.backend.setDmPersona(id, pid);
		const { conversations } = await this.backend.listDirectConversations();
		this.dms.forEach((d) => this.keepSeenDm(d));
		this.dms = conversations;
		this.dmsChanged();
	}

	/** "Show as" of a community or a conversation: asks, then presents the choice there. */
	async showAs(purpose: Extract<PersonaFor, { kind: 'community' | 'dmShown' }>): Promise<void> {
		const chosen = await this.personas.ask(purpose);
		if (!chosen) return;
		try {
			if (purpose.kind === 'community') await this.setCommunityPersona(purpose.id, chosen.persona);
			else await this.setDmPersona(purpose.id, chosen.persona);
		} catch (e) {
			this.error = plainText(e);
		}
	}

	/** Joins with an invite as the identity the person chooses; `undefined` when they closed the choice. */
	async joinInviteChoosing(code: string, host: string | null = null): Promise<Community | undefined> {
		const chosen: Chosen | undefined = await this.personas.ask({ kind: 'join', code });
		if (!chosen) return undefined;
		const c = await this.backend.joinInviteAs(code, chosen.persona, host);
		return this.communityJoined(c);
	}

	async createCommunityChoosing(name: string, host: string | null): Promise<Community | undefined> {
		const chosen = await this.personas.ask({ kind: 'create', name, host });
		if (!chosen) return undefined;
		const c = await this.backend.createCommunityAs(name, host, chosen.persona);
		return this.communityJoined(c);
	}

	/** "Message": the conversation with a person, as the identity the person chooses. */
	async messageChoosing(userId: Id): Promise<DirectConversation | undefined> {
		return this.writeChoosing([userId]);
	}

	/** The conversation with these people (a group for several, with an optional name).
	 * `undefined` also when it is still their request: the requests are shown instead. An attempt
	 * that is no longer `wanted` shows nothing; once `starting`, what is made cannot be stopped. */
	async writeChoosing(userIds: Id[], name?: string, attempt?: { wanted(): boolean; starting(): void }): Promise<DirectConversation | undefined> {
		const wanted = () => attempt?.wanted() ?? true;
		const chosen = await this.personas.ask({ kind: 'dm', users: userIds });
		if (!chosen || !wanted()) return undefined;
		attempt?.starting();
		const dm = await this.backend.openDirectConversationAs(userIds, chosen.persona, name);
		if (dm.request) {
			this.dmRequests = await this.backend.listDmRequests().catch(() => this.dmRequests);
			if (!wanted()) return undefined;
			this.writing = null;
			this.prefs.openRequests();
			return undefined;
		}
		if (dm.draft && !wanted()) return undefined;
		if (dm.notAsked) this.notAsked[dm.id] = dm.notAsked;
		if (dm.draft) this.drafts[dm.id] = dm;
		else if (!this.dm(dm.id)) this.handleEvent({ type: 'conversation.created', conversation: dm });
		else await this.refreshPersonas();
		if (!wanted()) return undefined;
		if (dm.notAsked) this.note(notAskedNote(dm.notAsked.map((id) => this.shownIn(dm.id, id).name)));
		return dm;
	}

	private async communityJoined(c: Community): Promise<Community> {
		await this.loadCommunity(c.id);
		if (!this.communities.some((x) => x.id === c.id)) this.communities = [...this.communities, c];
		this.prefs.syncRail();
		return c;
	}

	/** Profile display names found so far. */
	private profileNames: Record<Id, string> = {};
	private nameAsked = new Set<Id>();

	/** Keeps a person, named by their profile (a community's nick stays with its member), and asks
	 * for that profile once. */
	adopt(user: User) {
		// Member lists say nothing true about this account: what it has stays until it, or another
		// of its devices, chooses.
		const presence = this.presenceSeen.get(user.id) ?? (user.id === this.meId ? this.users[user.id]?.presence : undefined);
		if (presence) user = { ...user, presence };
		const known = this.profileNames[user.id];
		this.users[user.id] = known ? { ...user, displayName: known } : user;
		this.wantName(user.id);
	}

	/** Knows the authors of messages that no list names (someone who left, a remote person). */
	learnAuthors(messages: { authorId: Id }[]) {
		for (const m of messages) if (!this.users[m.authorId]) this.adopt(this.placeholder(m.authorId));
	}

	private wantName(id: Id) {
		if (this.nameAsked.has(id)) return;
		this.nameAsked.add(id);
		this.backend.displayNameOf(id).then(
			(name) => {
				if (!name) return;
				this.profileNames[id] = name;
				const u = this.users[id];
				if (u) u.displayName = name;
			},
			() => this.nameAsked.delete(id)
		);
	}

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
		return this.dms.find((d) => d.id === id) ?? this.drafts[id];
	}

	/** Opens the DM with a person: the existing one, or a draft that the first message starts. */
	async openDm(userId: Id): Promise<DirectConversation> {
		const dm = await this.backend.openDirectConversation([userId]);
		if (dm.draft) this.drafts[dm.id] = dm;
		else if (!this.dm(dm.id)) this.handleEvent({ type: 'conversation.created', conversation: dm });
		return dm;
	}

	dmTitle(dm: DirectConversation): string {
		if (dm.name) return dm.name;
		return dm.memberIds
			.filter((m) => m !== this.me?.id)
			.map((m) => this.shownIn(dm.id, m).name)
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

	/** What the badge of a channel or DM shows: the notification settings hide the unread count of a
	 * muted or silenced one, mentions stay (desktop `Chat::channel_badge`). */
	unreadFor(id: Id) {
		const raw = this.readStates[id] ?? { unread: 0, mentions: 0 };
		const [unread, mentions] = this.prefs.badgeOf(id, [raw.unread, raw.mentions]);
		return { ...raw, unread, mentions };
	}

	private sumBadges(ids: Id[]) {
		let unread = 0;
		let mentions = 0;
		for (const id of ids) {
			const u = this.unreadFor(id);
			unread += u.unread;
			mentions += u.mentions;
		}
		return { unread, mentions };
	}

	communityUnread(communityId: Id) {
		return this.sumBadges((this.structure[communityId]?.channels ?? []).map((c) => c.id));
	}

	dmUnread() {
		return this.sumBadges(this.listedDms.map((d) => d.id));
	}

	/** The conversations to list, the newest message first: not one with only a blocked person in it. */
	get listedDms(): DirectConversation[] {
		return listedDms(this.dms, this.blocked, this.meId ?? '');
	}

	dmHidden(id: Id): boolean {
		const dm = this.dm(id);
		return !!dm && isBlockedDm(dm, this.blocked, this.meId ?? '');
	}

	/** Whether the message is from a blocked person. */
	isHidden(m: Message): boolean {
		return isBlockedMessage(m, this.blocked, this.meId ?? '');
	}

	typingNames(conversationId: Id): string {
		void this.tick; // re-evaluate when the timer fires
		const ids = this.typing.who(conversationId, Date.now()).filter((u) => u !== this.me?.id && !this.isBlocked(u));
		return typingLabel(ids.map((u) => this.nameAt(conversationId, u)));
	}

	// --- conversations ---------------------------------------------------

	/** Tells the server which community is in view: it then sends who of its members is online. The
	 * client library remembers it and sends it again after a lost connection. */
	private focus() {
		// Read untracked: `open` runs inside an effect, which must not depend on the whole structure.
		const community = untrack(() => (this.activeId ? this.communityOf(this.activeId) : undefined));
		void this.backend.focus(community ?? null).catch(() => {});
	}

	/** Loads the newest page the first time a conversation is opened. */
	async open(conversationId: Id, side = false): Promise<void> {
		if (!side) {
			this.activeId = conversationId;
			this.focus();
		}
		const conv = this.ensure(conversationId);
		if (isDraft(conversationId)) {
			conv.loaded = true;
			return;
		}
		// The quick reactions offer a favourite of another community only when it can be used here.
		if (Object.keys(this.emojiUsage.used).some((e) => parseToken(e))) void this.loadUsableEmoji(conversationId);
		if (!conv.loaded && !conv.loading) {
			conv.loading = true;
			try {
				const page = await this.backend.getMessages(conversationId, { limit: PAGE_SIZE });
				// Events may have arrived while loading; merge instead of replace.
				this.learnAuthors(page.messages);
				conv.messages = mergeOlder(withoutArrived(conv.messages, page.messages), this.withLate(page.messages));
				conv.hasMore = page.hasMore;
				conv.hasNewer = false;
				conv.loaded = true;
				if (this.error === this.openError) this.error = null;
			} catch (e) {
				this.error = this.openError = plainText(e);
			} finally {
				conv.loading = false;
				this.forgetLate(conversationId);
			}
		}
		if (this.stale.has(conversationId)) await this.refresh(conversationId);
		this.markConversationRead(conversationId);
		void this.prefs.loadReceipts(conversationId);
		if (!this.isThread(conversationId)) void this.loadPins(conversationId);
		this.startPreviews(conversationId);
	}

	/** Opens a thread in the thread lane of its channel (the thread is part of the URL). */
	openThread(t: ThreadInfo) {
		const community = this.communityOf(t.channelId);
		if (!community) return;
		this.fieldRequest = { id: t.id, why: 'channel' };
		this.lanes.navigate(threadPath(community, t.channelId, t.id));
	}

	/** Shows a conversation beside the main one (an extra lane, an open thread): it loads, and
	 * counts as read while shown. Call the result when it is no longer shown. */
	watch(conversationId: Id): () => void {
		// Called inside effects: it writes `watching`, so it must not read it as a dependency.
		untrack(() => {
			this.watching[conversationId] = (this.watching[conversationId] ?? 0) + 1;
			void this.open(conversationId, true);
		});
		return () => {
			const n = (this.watching[conversationId] ?? 1) - 1;
			if (n > 0) this.watching[conversationId] = n;
			else delete this.watching[conversationId];
		};
	}

	/** Whether the user is looking at the conversation: the main one, or one shown beside it. */
	isWatched(conversationId: Id): boolean {
		return this.activeId === conversationId || (this.watching[conversationId] ?? 0) > 0;
	}

	/** The conversation id is a thread's (a thread's messages are a conversation of their own). */
	isThread(conversationId: Id): boolean {
		return !!this.threads.list.find(conversationId);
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
			this.learnAuthors(page.messages);
				conv.messages = mergeOlder(withoutArrived(conv.messages, page.messages), this.withLate(page.messages));
			conv.hasMore = page.hasMore;
		} finally {
			conv.loading = false;
			this.forgetLate(conversationId);
			// A refresh that found the conversation busy.
			if (this.stale.has(conversationId) && this.isWatched(conversationId)) void this.refresh(conversationId);
		}
	}

	/** Whether the user can see the app: its window is on the screen and in use. */
	private attended = true;
	/** What to mark read once they can. */
	private readonly unseen = new Set<Id>();

	/** The window came into use, or went out of it. What came meanwhile in an open conversation was
	 * seen by nobody: told as read too early, the user's other devices have nothing to notify of. */
	attend(now: boolean) {
		this.attended = now;
		if (!now) return;
		const seen = [...this.unseen].filter((id) => this.isWatched(id));
		this.unseen.clear();
		for (const id of seen) this.markConversationRead(id);
	}

	markConversationRead(conversationId: Id) {
		if (!this.attended) {
			this.unseen.add(conversationId);
			return;
		}
		// Not listed again since a break: it does not show what there is to read.
		if (this.stale.has(conversationId)) return;
		const list = this.conversations[conversationId]?.messages;
		const last = list?.findLast((m) => !m.id.startsWith('pending:'));
		if (!last) return;
		const state = this.readStates[conversationId];
		if (this.isThread(conversationId)) {
			if (last) this.threads.read(conversationId, last.id);
			return;
		}
		if (state && state.unread === 0 && state.lastReadId === last.id) return;
		this.readStates = markReadState(this.readStates, conversationId, last.id);
		void this.backend.markRead(conversationId, last.id);
		void closeShown(conversationId).catch(() => {});
	}

	// --- messages --------------------------------------------------------

	/** The first message of a draft DM: it starts the DM, as a request if they do not know the user. */
	private async sendFirst(draftId: Id, content: string, files: File[]) {
		if (files.length > 0) {
			this.error = 'No attachments until they accept your message.';
			this.giveBack(draftId, content);
			return;
		}
		const text = content.trim();
		const peer = draftPeer(draftId);
		if (!text || !peer) return;
		try {
			// The persona chosen for the draft starts the conversation with it, in the request itself.
			const persona = this.drafts[draftId]?.myPersona ?? null;
			const dm = await this.backend.sendFirstMessage(peer, text, persona);
			delete this.drafts[draftId];
			if (!this.dm(dm.id)) this.handleEvent({ type: 'conversation.created', conversation: dm });
			// The event of the new DM may have come first, without the persona.
			else if (persona) this.dms = this.dms.map((d) => (d.id === dm.id ? dm : d));
			this.draftStarted[draftId] = dm.id;
			this.lanes.draftStarted(draftId, dm.id);
		} catch (e) {
			this.error = plainText(e);
			this.giveBack(draftId, content);
		}
	}

	/** A first message that did not go out: its text goes back into the input field. */
	private giveBack(draftId: Id, text: string) {
		this.returned = { conversationId: draftId, nonce: messageName(), text, picks: [] };
	}

	async send(conversationId: Id, content: string, files: File[] = []): Promise<void> {
		if (isDraft(conversationId)) return this.sendFirst(conversationId, content, files);
		// A known bot command goes as a command invocation, not as text (desktop `send_message`); it arrives as an event.
		const command = files.length === 0 ? this.commandFor(conversationId, content) : null;
		if (command) {
			try {
				await this.backend.sendCommand(conversationId, command);
			} catch (e) {
				this.error = plainText(e);
			}
			return;
		}
		// The draft may be another one after the wait: its picks belong to what is sent.
		const picks = this.channelPicked.get(conversationId)?.picks;
		this.channelPicked.delete(conversationId);
		await this.loadForShortcodes(conversationId, content);
		const resolved = resolve(content.trim(), this.mentionables(conversationId), this.channelRefs(conversationId), picks);
		const text = expandShortcodes(resolved.text, this.pickerEmoji(conversationId));
		const mentions = { users: resolved.users, roles: resolved.roles, everyone: resolved.everyone };
		if (!text && files.length === 0) return;
		if (!this.me) return;
		for (const [i, f] of files.entries()) {
			const why = this.mayAttach(conversationId, i, f.size);
			if (why) {
				this.error = why;
				return;
			}
		}
		const nonce = messageName();
		const replyTo = this.replyTo[conversationId];
		this.replyTo[conversationId] = undefined;
		const conv = this.ensure(conversationId);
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
		this.outbox.set(nonce, { files, uploaded: [], content: text, replyTo, mentions });
		await this.deliver(conversationId, nonce);
		this.markConversationRead(conversationId);
	}

	/** Why one more file may not be attached to a message of the conversation that has `attached`
	 * files; `null` if it may. */
	mayAttach(conversationId: Id, attached: number, size: number): string | null {
		return mayAttach(attached, 0, size, this.backend.fileLimit(conversationId));
	}

	/** Uploads what is not uploaded yet and sends a pending message. Its files stay until it is
	 * confirmed, for a retry. */
	private async deliver(conversationId: Id, nonce: string): Promise<void> {
		const conv = this.conversations[conversationId];
		const job = this.outbox.get(nonce);
		if (!conv || !job) return;
		let refused: unknown;
		try {
			// One after another: each file is in memory several times while it goes. Each finished
			// upload is kept, also when another one fails.
			for (const [i, f] of job.files.entries()) {
				try {
					job.uploaded[i] ??= await this.backend.uploadAttachment(conversationId, f);
				} catch (e) {
					refused ??= e;
				}
			}
			if (refused) throw refused;
			const sent = await this.backend.sendMessage(conversationId, {
				content: job.content,
				replyTo: job.replyTo,
				sticker: job.sticker,
				attachments: job.uploaded as Attachment[],
				mentions: job.mentions,
				nonce
			});
			conv.messages = reconcile(conv.messages, nonce, sent);
			this.noteDropped(sent.droppedPictures);
			this.outbox.delete(nonce);
		} catch (e) {
			// It arrived all the same (the answer was lost).
			if (conv.messages.some((m) => m.nonce === nonce && !m.id.startsWith('pending:'))) {
				this.outbox.delete(nonce);
				return;
			}
			const uploadsGone = UPLOADS_GONE.test(e instanceof Error ? e.message : '') && job.files.length > 0;
			if (uploadsGone || channelOpened(e)) {
				// The server may have it already, if an earlier answer was lost.
				const since = conv.messages.find((m) => m.nonce === nonce)?.createdAt ?? 0;
				const found = await this.findSent(conversationId, nonce, since).catch(() => undefined);
				if (found) {
					conv.messages = reconcile(conv.messages, nonce, found);
					this.outbox.delete(nonce);
					return;
				}
				// Not to be told: the uploads stay, and the next try looks again.
				if (uploadsGone && found === null) {
					job.uploaded = [];
					this.error = 'The server no longer has the uploaded files. Retry to upload them again.';
				}
			}
			conv.messages = markFailed(conv.messages, nonce);
			// Why a file did not go: too large, the storage is full.
			if (refused) this.error = plainText(refused);
			// A held chat says why above the input field.
			void this.loadHold(conversationId);
			if (channelOpened(e)) {
				this.error = e.message;
				// Its text goes back into the input field, if that is empty; files stay with the message.
				if (!job.sticker && job.files.length === 0) {
					const { picks } = editChannels(job.content, this.channelRefs(conversationId));
					this.returned = { conversationId, nonce, text: this.mentionText(job.content, conversationId), replyTo: job.replyTo, picks };
				}
			}
			// A content rule of the community refused it: say which (the message stays to be changed).
			if (e instanceof Error && e.name === 'BlockedByRule') this.error = e.message;
		}
	}

	/** The message sent with `nonce` at about `since`: `null` if the server does not have it,
	 * `undefined` if that could not be told. */
	private async findSent(conversationId: Id, nonce: string, since: number): Promise<Message | null | undefined> {
		let before: Id | undefined;
		for (let i = 0; i < SEARCH_PAGES; i++) {
			const page = await this.backend.getMessages(conversationId, { limit: PAGE_SIZE, ...(before && { before }) });
			const found = page.messages.find((m) => m.nonce === nonce && m.authorId === this.meId);
			if (found) return found;
			const oldest = page.messages[0];
			if (!page.hasMore || !oldest || oldest.createdAt < since - CLOCK_SKEW_MS) return null;
			before = oldest.id;
		}
		return undefined;
	}

	async retry(conversationId: Id, nonce: string): Promise<void> {
		const conv = this.conversations[conversationId];
		const m = conv?.messages.find((x) => x.nonce === nonce);
		if (!conv || !m) return;
		if (!this.outbox.has(nonce)) {
			if (m.attachments.some((a) => a.id.startsWith('tmp:'))) {
				this.error = 'The files of this message are no longer here. Delete it and attach them again.';
				return;
			}
			this.outbox.set(nonce, {
				files: [],
				uploaded: [...m.attachments],
				content: m.content,
				replyTo: m.replyTo,
				sticker: m.sticker,
				mentions: mentionsIn(m.content)
			});
		}
		this.forgetReturned(nonce);
		conv.messages = retryPending(conv.messages, nonce);
		await this.deliver(conversationId, nonce);
	}

	/** What another tab that takes over would lose here. */
	private unsentCounts(): Unsent | undefined {
		const messages = Object.values(this.conversations).reduce((n, c) => n + c.messages.filter((m) => m.id.startsWith('pending:')).length, 0);
		const uploads = [...this.outbox.values()].reduce((n, job) => n + job.files.length - job.uploaded.filter(Boolean).length, 0);
		const drafts = Object.values(this.edits).filter((e) => e.draft.trim() !== e.original).length;
		return countUnsent({ messages, uploads, drafts });
	}

	/** The client has stopped and the page was not loaded again: the user is asked to. */
	stopped = $state(false);
	private toldStuck = false;

	/** The client has stopped: loads the page again if that loses nothing. */
	private rescue(trace: StuckTrace): boolean {
		// A crashed client is over, whatever the connection says.
		if ((this.connected !== true && trace.why !== 'crash') || !this.meId) return false;
		if (!this.losesByReload() && mayRescue(() => sessionStorage, Date.now()) && this.reloadKeeping(trace)) return true;
		if (!this.toldStuck) {
			this.toldStuck = true;
			console.warn('Harmony has stopped:', JSON.stringify(trace));
			this.stopped = true;
		}
		return false;
	}

	/** Whether a reload would take something from the user that cannot be kept. */
	private losesByReload(): boolean {
		const written = [...drafts].filter(([, d]) => d.text.trim()).map(([id]) => id);
		const sending = Object.entries(this.conversations).flatMap(([id, c]) => (c.messages.some((m) => m.id.startsWith('pending:')) ? [id] : []));
		const { busy, comparing, recovery } = this.approvalUi;
		return (
			!!this.voice.current ||
			[...drafts.values()].some((d) => d.files.length > 0) ||
			[...this.outbox.values()].some((job) => job.files.length > 0) ||
			Object.values(this.edits).some((e) => e.draft.trim() !== e.original) ||
			// A chat that does not exist yet is not there after the reload.
			[...written, ...sending].some(isDraft) ||
			// A recovery code is shown once.
			this.devices.newWayUi.open ||
			busy ||
			!!comparing ||
			!!recovery ||
			showsMore(document, location.pathname) ||
			writesElsewhere(document)
		);
	}

	/** Loads the page again with the drafts and the messages on their way kept; `false` if the
	 * browser does not keep them. */
	private reloadKeeping(trace: StuckTrace): boolean {
		if (!this.meId) return false;
		const sent = Object.values(this.conversations).flatMap((c) =>
			c.messages.flatMap(({ id, nonce, conversationId, content, createdAt, replyTo, sticker }) =>
				id.startsWith('pending:') && nonce ? [{ conversationId, nonce, content, createdAt, replyTo, sticker }] : []
			)
		);
		const texts = Object.fromEntries([...drafts].map(([id, d]) => [id, d.text]));
		try {
			stash(sessionStorage, Date.now(), { account: this.meId, drafts: texts, sent }, trace);
		} catch {
			dropKept(() => sessionStorage);
			return false;
		}
		this.backend.reload();
		return true;
	}

	/** The user chose to load the page again: what can be kept is. */
	reloadStopped() {
		if (!this.reloadKeeping({ why: 'user' })) this.backend.reload();
	}

	/** What was kept when the page loaded itself again: drafts in their fields, and messages that
	 * were on their way as not sent. Those that had arrived go when the conversation is listed. */
	private takeBack(account: Id) {
		const kept = takeKept(() => sessionStorage, account);
		if (!kept) return;
		for (const [id, text] of Object.entries(kept.drafts)) if (!drafts.has(id)) drafts.set(id, { text, files: [] });
		for (const { createdAt, ...m } of kept.sent) {
			const conv = this.ensure(m.conversationId);
			conv.messages = markFailed(insertMessage(conv.messages, createPending({ ...m, authorId: account, now: createdAt })), m.nonce);
		}
	}

	/** The texts of the messages that are not sent yet. */
	unsent(): string[] {
		return Object.values(this.conversations).flatMap((c) => c.messages.filter((m) => m.id.startsWith('pending:') && m.content).map((m) => m.content));
	}

	async copyUnsent() {
		try {
			await navigator.clipboard.writeText(this.unsent().join('\n\n'));
		} catch {
			this.error = 'Could not copy. Select the text in the conversation instead.';
		}
	}

	/** The text of the message that came back, if it is this conversation's: it is no longer in the list then. */
	takeReturned(conversationId: Id): string | null {
		const back = this.returned;
		if (back?.conversationId !== conversationId) return null;
		// A reply chosen meanwhile stays.
		this.replyTo[conversationId] ??= back.replyTo;
		this.discardFailed(conversationId, back.nonce);
		this.channelPicked.set(conversationId, { text: back.text, picks: back.picks });
		return back.text;
	}

	/** The message was sent again or thrown away: its text does not come back. */
	private forgetReturned(nonce: string) {
		if (this.returned?.nonce === nonce) this.returned = null;
	}

	discardFailed(conversationId: Id, nonce: string) {
		this.forgetReturned(nonce);
		this.outbox.delete(nonce);
		const conv = this.conversations[conversationId];
		if (conv) conv.messages = conv.messages.filter((m) => m.nonce !== nonce || m.delivery !== 'failed');
	}

	/** `false`: the channel is no longer private, and the edit was not sent. */
	async edit(conversationId: Id, messageId: Id, typed: string, picks?: ChannelPick[]): Promise<boolean> {
		const before = this.conversations[conversationId]?.messages.find((m) => m.id === messageId)?.content ?? '';
		const linked = picks ?? editChannels(before, this.channelRefs(conversationId)).picks;
		await this.loadForShortcodes(conversationId, typed);
		const content = expandShortcodes(resolve(typed, this.mentionables(conversationId), this.channelRefs(conversationId), linked).text, this.pickerEmoji(conversationId));
		try {
			this.noteDropped(await this.backend.editMessage(conversationId, messageId, content));
		} catch (e) {
			this.error = channelOpened(e) ? e.message : `Could not save the edit: ${plainText(e)}`;
			return false;
		}
		this.applyEdit(conversationId, messageId, content);
		return true;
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
			this.error = `Could not delete the message: ${plainText(e)}`;
		}
	}

	/** Adds or takes back a reaction: the pressed one (`tag`), or the one a choice of `emoji` means
	 * (`chosenReaction`), or else a new one. */
	async react(conversationId: Id, messageId: Id, emoji: string, tag?: string) {
		if (!this.me) return;
		const conv = this.conversations[conversationId];
		const m = conv?.messages.find((x) => x.id === messageId);
		if (!m) return;
		const there = tag ? m.reactions.find((r) => r.tag === tag) : chosenReaction(m.reactions, emoji, this.me.id);
		const on = !(there && hasReacted(there, this.me.id));
		// Optimistic toggle; the server's event confirms the count.
		const before = m.reactions;
		m.reactions = toggleReaction(m.reactions, emoji, this.me.id, there?.tag);
		if (on) this.noteEmoji(emoji);
		if (there) delete this.reactors[`${messageId} ${reactionKey(there)}`];
		try {
			this.noteDropped(await this.backend.setReaction(conversationId, messageId, emoji, on, there?.tag));
		} catch (e) {
			m.reactions = before;
			if (channelOpened(e)) this.error = e.message;
		}
	}

	/** Says once that an emoji of another community went as its name only. */
	private noteDropped(ids: Id[] | undefined) {
		if (ids?.length) this.error = AS_TEXT;
	}

	// ---- custom emoji, stickers and the emoji picker (desktop `expressions.rs`) ----

	async loadExpressions(communityId: Id) {
		this.expressions[communityId] = await this.backend.listExpressions(communityId).catch((): Expressions => ({ emoji: [], stickers: [] }));
	}

	/** Asks which emoji can be used in a conversation; what is known stays until the answer. */
	async loadUsableEmoji(conversationId: Id) {
		const session = this.meId;
		const groups = await this.backend.usableEmoji(conversationId).catch(() => undefined);
		if (groups && session === this.meId) this.usable[conversationId] = groups;
	}

	/** Loads them if a text to be sent names one that this device cannot turn into a token yet,
	 * or one that could not be sent here when last asked (a DM that was not accepted then). */
	async loadForShortcodes(conversationId: Id, text: string) {
		if (!SHORTCODE.test(text)) return;
		const refused = () => this.offeredEmoji(conversationId).some((e) => !e.sendable && text.includes(`:${e.name}:`));
		if (this.usable[conversationId] && !refused()) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		await Promise.race([this.loadUsableEmoji(conversationId), new Promise((done) => (timer = setTimeout(done, SHORTCODE_WAIT_MS)))]);
		clearTimeout(timer);
	}

	/** The custom emoji of all communities, as offered in a conversation: those of its own
	 * community first (as they are now), then the others as last asked. */
	emojiGroups(conversationId: Id): EmojiGroup[] {
		const c = this.communityOf(conversationId);
		const mine = c ? (this.expressions[c]?.emoji ?? []) : [];
		const own = c && mine.length ? [{ communityId: c, name: this.community(c)?.name ?? '', own: true, sendable: true, emoji: mine }] : [];
		const ids = new Set(mine.map((e) => e.id));
		const others = (this.usable[conversationId] ?? []).flatMap((g) => {
			if (g.own || g.communityId === c) return [];
			const emoji = g.emoji.filter((e) => !ids.has(e.id));
			// A DM's first message goes as text only.
			return emoji.length ? [{ ...g, emoji, sendable: g.sendable && !isDraft(conversationId) }] : [];
		});
		return [...own, ...others];
	}

	/** The custom emoji that can be used in a conversation now, its own community's first. */
	pickerEmoji(conversationId: Id): CustomEmoji[] {
		return this.emojiGroups(conversationId)
			.filter((g) => g.sendable)
			.flatMap((g) => g.emoji);
	}

	/** The same and those that cannot be used, for the suggestions. */
	offeredEmoji(conversationId: Id): OfferedEmoji[] {
		return this.emojiGroups(conversationId)
			.flatMap((g) => g.emoji.map((e) => ({ ...e, communityId: g.communityId, communityName: g.name, own: g.own, sendable: g.sendable })))
			.sort((a, b) => Number(b.sendable) - Number(a.sendable));
	}

	/** The stickers of all communities; only those of the conversation's own can be sent. */
	stickerGroups(conversationId: Id): { communityId: Id; name: string; sendable: boolean; stickers: Sticker[] }[] {
		const own = this.communityOf(conversationId);
		return this.communities
			.map((c) => ({ communityId: c.id, name: c.name, sendable: c.id === own, stickers: this.expressions[c.id]?.stickers ?? [] }))
			.filter((g) => g.stickers.length)
			.sort((a, b) => Number(b.sendable) - Number(a.sendable));
	}

	pickerStickers(conversationId: Id): Sticker[] {
		const c = this.communityOf(conversationId);
		return c ? (this.expressions[c]?.stickers ?? []) : [];
	}

	/** Where the picture of the emoji `id` in a message or reaction comes from: what came with it,
	 * else the conversation's community. `mine`: not confirmed by the server yet, or a quick
	 * reaction, so any of this account's communities will do. `undefined`: it shows as `:name:`. */
	emojiRef(conversationId: Id, id: Id, pictures?: EmojiPicture | EmojiPicture[], mine = false): PictureRef | undefined {
		const list = Array.isArray(pictures) ? pictures : pictures ? [pictures] : [];
		if (list.length) return { conversation: conversationId, emoji: id, pictures: list };
		const c = this.communityOf(conversationId);
		if (c && this.expressions[c]?.emoji.some((e) => e.id === id)) return { community: c, expression: id };
		if (!mine) return undefined;
		const from = this.emojiGroups(conversationId).find((g) => g.emoji.some((e) => e.id === id));
		return from ? { community: from.communityId, expression: id } : undefined;
	}

	/** Whether an emoji (a Unicode emoji or a `<:name:id>` token) is one of `custom` or Unicode. */
	private usableOf(custom: readonly CustomEmoji[]): (emoji: string) => boolean {
		return (e) => {
			const t = parseToken(e);
			return !t || custom.some((x) => x.id === t.id);
		};
	}

	/** `emoji` was used (a reaction added, or one picked into the composer). */
	noteEmoji(emoji: string) {
		this.emojiUsage.record(emoji, Date.now());
		writePref(USAGE_KEY + (this.meId ?? ''), JSON.stringify(this.emojiUsage.toJSON()));
		this.usageTick++;
	}

	/** The three quick reactions: the user's favourites, filled up with 👍 ❤️ 😂. */
	quickReactions(conversationId: Id): string[] {
		void this.usageTick;
		return this.emojiUsage.quick(Date.now(), this.usableOf(this.pickerEmoji(conversationId)));
	}

	/** The most used emoji of those usable, for the picker's "Frequently used". */
	frequentEmoji(custom: readonly CustomEmoji[], n: number): string[] {
		void this.usageTick;
		return this.emojiUsage.top(n, Date.now(), this.usableOf(custom));
	}

	/** There are no live events for emoji and stickers: a message that uses one this device does not
	 * know yet (it was added a moment ago) makes the community's lists load again. */
	private refreshExpressionsFor(m: Message) {
		const community = this.communityOf(m.conversationId);
		if (!community) return;
		const have = this.expressions[community];
		const ids = [...m.content.matchAll(/<:[^:<>\s]+:([^:<>\s]+)>/g)].map((x) => x[1]);
		const unknown = ids.some((id) => !m.emojiPictures?.[id] && !have?.emoji.some((e) => e.id === id)) || (m.sticker && !have?.stickers.some((s) => s.id === m.sticker));
		if (unknown) void this.loadExpressions(community);
	}

	/** Sends a sticker of the community as a message without text. */
	async sendSticker(conversationId: Id, stickerId: Id): Promise<void> {
		if (!this.me || !this.pickerStickers(conversationId).some((s) => s.id === stickerId)) return;
		const nonce = messageName();
		const conv = this.ensure(conversationId);
		conv.messages = insertMessage(conv.messages, createPending({ nonce, conversationId, authorId: this.me.id, content: '', now: Date.now(), sticker: stickerId }));
		try {
			const sent = await this.backend.sendMessage(conversationId, { content: '', sticker: stickerId, nonce });
			conv.messages = reconcile(conv.messages, nonce, sent);
		} catch {
			conv.messages = markFailed(conv.messages, nonce);
		}
		this.markConversationRead(conversationId);
	}

	canManageExpressions(communityId: Id): boolean {
		return !!this.manageExpressions[communityId];
	}

	/** Runs a change of the community's emoji or stickers: what to tell the user, then reloads. */
	private async changeExpressions(communityId: Id, run: () => Promise<string>): Promise<string> {
		try {
			const note = await run();
			await this.loadExpressions(communityId);
			return note;
		} catch (e) {
			return plainText(e);
		}
	}

	/** Why a picture is not fit for an emoji or sticker, or `null` (desktop `load_picture`). */
	private async pictureProblem(file: File, limit: number): Promise<string | null> {
		if (file.size > limit) return `${file.name} is larger than ${limit / 1024} KB, the most this picture can be.`;
		const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
		const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
		const gif = b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46;
		const webp = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
		return png || gif || webp ? null : `${file.name} is not a PNG, GIF or WebP picture.`;
	}

	/** The count limits of a community (the host says no too; this saves the upload). */
	private fullOf(communityId: Id, kind: 'emoji' | 'sticker'): boolean {
		const e = this.expressions[communityId];
		if (!e) return false;
		if (kind === 'sticker') return e.stickers.length >= MAX_STICKERS;
		return e.emoji.filter((x) => !x.animated).length >= MAX_STATIC_EMOJI && e.emoji.filter((x) => x.animated).length >= MAX_ANIMATED_EMOJI;
	}

	/** Adds an emoji; returns what to tell the user. */
	async createEmoji(communityId: Id, name: string, file: File): Promise<string> {
		const bad = checkName(name.trim()) ?? (await this.pictureProblem(file, EMOJI_BYTES));
		if (bad) return bad;
		if (this.fullOf(communityId, 'emoji')) return FULL;
		return this.changeExpressions(communityId, async () => `Added :${(await this.backend.createEmoji(communityId, name.trim(), file)).name}:`);
	}

	async createSticker(communityId: Id, name: string, description: string, file: File): Promise<string> {
		const bad =
			checkName(name.trim()) ??
			(description.length > DESCRIPTION_MAX ? `A description is at most ${DESCRIPTION_MAX} characters.` : null) ??
			(await this.pictureProblem(file, STICKER_BYTES));
		if (bad) return bad;
		if (this.fullOf(communityId, 'sticker')) return FULL;
		return this.changeExpressions(communityId, async () => `Added the sticker ${(await this.backend.createSticker(communityId, name.trim(), description.trim(), file)).name}`);
	}

	async renameEmoji(communityId: Id, id: Id, name: string): Promise<string> {
		const bad = checkName(name.trim());
		if (bad) return bad;
		return this.changeExpressions(communityId, async () => {
			await this.backend.renameEmoji(communityId, id, name.trim());
			return `Renamed to :${name.trim()}:`;
		});
	}

	async updateSticker(communityId: Id, id: Id, name: string, description: string): Promise<string> {
		const bad = checkName(name.trim());
		if (bad) return bad;
		return this.changeExpressions(communityId, async () => {
			await this.backend.updateSticker(communityId, id, name.trim(), description.trim());
			return `Saved the sticker ${name.trim()}`;
		});
	}

	async deleteExpression(communityId: Id, kind: 'emoji' | 'sticker', id: Id): Promise<string> {
		return this.changeExpressions(communityId, async () => {
			await (kind === 'emoji' ? this.backend.deleteEmoji(communityId, id) : this.backend.deleteSticker(communityId, id));
			return 'Deleted.';
		});
	}

	/** What the Markdown renderer needs in a conversation (or, with none, for a bio). */
	mdContext(conversationId?: Id, message?: Message): MdContext {
		const role = (id: Id) => Object.values(this.roster).flatMap((r) => r.roles).find((x) => x.id === id);
		return {
			userName: (id) => (conversationId ? this.nameAt(conversationId, id) : this.userName(id)),
			isMe: (id) => id === this.meId,
			roleName: (id) => role(id)?.name,
			roleColor: (id) => role(id)?.color,
			channelName: (id) => this.channelName(id),
			openChannel: (id, e) => this.openChannel(id, e),
			emoji: (id) => {
				const ref = conversationId ? this.emojiRef(conversationId, id, message?.emojiPictures?.[id], message?.delivery === 'pending') : undefined;
				if (!ref) return undefined;
				const url = this.pictureUrl(ref);
				return !url && this.pictureFailed(ref) ? undefined : { url };
			}
		};
	}

	/** The preview line of a message: its text without formatting, or `[sticker]`. */
	snippetOf(m: Message): string {
		if (m.sticker && !m.content) return '[sticker]';
		return snippet(this.textOf(m));
	}

	/** A message's text as it reads: without formatting, mentions by name. */
	textOf(m: Message): string {
		const names: Record<Id, string> = {};
		// Someone not loaded is named by their address, as in the message.
		for (const x of m.content.matchAll(/<@([^>\s&]+)>/g)) if (this.users[x[1]] || x[1].includes('@')) names[x[1]] = this.nameAt(m.conversationId, x[1]);
		return namingChannels(m.content, (id) => this.channelName(id), (text) => this.backend.plainText(text, names));
	}

	/** The parsed Markdown of a message or bio, kept while the same text is shown. */
	private parsed = new Map<string, MdBlock[]>();
	markdown(text: string): MdBlock[] {
		let doc = this.parsed.get(text);
		if (!doc) {
			if (this.parsed.size > 500) this.parsed.clear();
			doc = this.backend.parseMarkdown(text);
			this.parsed.set(text, doc);
		}
		return doc;
	}

	/** Asks who reacted, once (desktop `ReactionHover`). */
	async loadReactors(conversationId: Id, messageId: Id, tag: string) {
		const key = `${messageId} ${tag}`;
		if (this.reactors[key] || this.asking.has(key)) return;
		this.asking.add(key);
		try {
			this.reactors[key] = await this.backend.reactionUsers(conversationId, messageId, tag);
		} catch {
			/* the hover then shows the count only */
		} finally {
			this.asking.delete(key);
		}
	}

	reactorNames(messageId: Id, tag: string, conversationId: Id): string[] {
		return (this.reactors[`${messageId} ${tag}`] ?? []).map((u) => this.nameAt(conversationId, u));
	}

	/** The community a channel belongs to. */
	communityOf(conversationId: Id): Id | undefined {
		const thread = this.threads.list.find(conversationId);
		if (thread) conversationId = thread.channelId;
		const has = (list: Channel[] | undefined) => !!list?.some((ch) => ch.id === conversationId);
		return Object.keys(this.structure).find((c) => has(this.structure[c].channels) || has(this.structure[c].voice));
	}

	/** People who can be mentioned where the user is: the members of the community or the other
	 * people of the DM, and in a community its roles and `@everyone`. Roles that are not mentionable,
	 * and `@everyone`, are offered only with the permission (desktop `mentionables`). */
	mentionables(conversationId: Id): Mentionable[] {
		const dm = this.dms.find((d) => d.id === conversationId);
		const community = dm ? undefined : this.communityOf(conversationId);
		const ids = dm ? dm.memberIds : community ? (this.roster[community]?.members ?? []).map((m) => m.userId) : [];
		const out: Mentionable[] = [...new Set(ids.filter((u) => u !== this.meId))].map((u) => ({ kind: 'user', id: u, name: this.shownIn(dm?.id ?? community, u).name }));
		const roster = community ? this.roster[community] : undefined;
		if (community && roster) {
			const all = !!roster.mentionEveryone;
			for (const r of roster.roles) if (r.id !== community && (r.mentionable || all)) out.push({ kind: 'role', id: r.id, name: r.name, color: r.color });
			if (all) out.push({ kind: 'everyone', id: '', name: 'everyone' });
		}
		return out;
	}

	/** The channels `#` can link to: those of the community the writer sees, in the order of the
	 * channel list. None in a DM. */
	channelRefs(conversationId: Id): ChannelRef[] {
		const community = this.dms.some((d) => d.id === conversationId) ? undefined : this.communityOf(conversationId);
		if (!community) return [];
		const voice = this.voice.supported ? (this.structure[community].voice ?? []) : [];
		const groups = this.manage.groups(community);
		const texts = groups.flatMap((g) => g.channels.map((c) => c.name.toLowerCase()));
		const twin = (name: string) => texts.indexOf(name.toLowerCase()) !== texts.lastIndexOf(name.toLowerCase());
		return [
			...groups.flatMap((g) => g.channels.map((c) => ({ id: c.id, name: c.name, ...(twin(c.name) ? { category: g.name ?? '' } : {}) }))),
			...voice.map((c) => ({ id: c.id, name: c.name, voice: true }))
		];
	}

	/** Channels picked from the suggestions for what is being written, per conversation, and the
	 * text the field held when last seen. */
	private channelPicked = new Map<Id, { text: string; picks: ChannelPick[] }>();

	/** `before` and `after` are the text of the field around what is being completed. */
	pickChannel(conversationId: Id, name: string, id: Id, before = '', after = '') {
		const held = this.channelPicked.get(conversationId) ?? { text: '', picks: [] };
		held.picks = addPick(held.picks, before, after, this.channelRefs(conversationId), [name, id]);
		// What the field holds once completed, so that the new link is not taken for a typed one.
		held.text = `${before}#${name} ${after}`;
		this.channelPicked.set(conversationId, held);
	}

	/** The field of the conversation now holds `text`: an emptied one forgets its picks. */
	syncPicks(conversationId: Id, text: string, cursor?: number) {
		const held = this.channelPicked.get(conversationId);
		if (!held) return;
		if (!text.trim()) return void this.channelPicked.delete(conversationId);
		held.picks = picksAfterEdit(held.picks, this.channelRefs(conversationId), held.text, text, cursor);
		held.text = text;
	}

	/** Opens the field that edits a message, with the picks of its links. */
	startEdit(key: string, content: string, conversationId: Id) {
		const text = this.mentionText(content, conversationId);
		this.edits[key] = { draft: text, original: text, picks: editChannels(content, this.channelRefs(conversationId)).picks };
	}

	/** An emptied edit field forgets its picks, as the composer does. */
	typeEdit(key: string, conversationId: Id, text: string, cursor?: number) {
		const edit = this.edits[key];
		if (!edit) return;
		edit.picks = text.trim() ? picksAfterEdit(edit.picks, this.channelRefs(conversationId), edit.draft, text, cursor) : [];
		edit.draft = text;
	}

	/** The name of a channel of any community, if the account sees it. */
	channelName(id: Id): string | undefined {
		for (const s of Object.values(this.structure)) {
			const found = s.channels.find((c) => c.id === id) ?? s.voice?.find((c) => c.id === id);
			if (found) return found.name;
		}
		return undefined;
	}

	/** A press on a channel link: what a press in the channel list does. */
	openChannel(id: Id, e?: MouseEvent) {
		const community = this.communityOf(id);
		if (!community) return;
		const voice = !!this.structure[community].voice?.some((c) => c.id === id);
		if (voice && (!this.voice.supported || this.voice.unsupportedReason)) return;
		if (!voice && e && this.lanes.sidebarClick(e, { community, channel: id })) {
			this.profileOpen = null;
			return;
		}
		if (e?.button) return;
		// A link in a profile: the channel must not open behind it.
		this.profileOpen = null;
		void goto(channelPath(community, id));
		if (voice) void this.voice.join(id);
	}

	/** The bot commands to offer for the word typed after the `/`: those of bots that are still members. */
	commandCandidates(conversationId: Id, query: string): BotCommand[] {
		const community = this.communityOf(conversationId);
		if (!community) return [];
		const members = new Set((this.roster[community]?.members ?? []).map((m) => m.userId));
		return filterCommands((this.commands[community] ?? []).filter((c) => members.has(c.bot)), query);
	}

	/** The command `content` invokes in a channel, if it is one of its bots' commands. */
	private commandFor(conversationId: Id, content: string) {
		if (!content.trim().startsWith('/')) return null;
		const community = this.communityOf(conversationId);
		if (!community) return null;
		const members = new Set((this.roster[community]?.members ?? []).map((m) => m.userId));
		return parseCommand((this.commands[community] ?? []).filter((c) => members.has(c.bot)), content);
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
	mentionText(content: string, conversationId: Id): string {
		const linked = editChannels(content, this.channelRefs(conversationId)).text;
		return toDisplay(linked, (u) => (this.users[u] ? this.nameAt(conversationId, u) : undefined), (r) => this.roleName(r));
	}

	/** Messages that came while the connection was down are not events: the read states say what is
	 * unread. The conversation in view stays as it is (it is being read). */
	private async refreshReads() {
		// Messages that arrive live while the snapshot is on its way may be missing from it.
		const before = this.readStates;
		try {
			const reads = await this.backend.getReadStates();
			const next: ReadStates = Object.fromEntries(reads.map((r) => [r.conversationId, r]));
			for (const [id, live] of Object.entries(this.readStates)) {
				if (live === before[id]) continue;
				const snap = next[id];
				next[id] = snap ? { ...snap, unread: Math.max(snap.unread, live.unread), mentions: Math.max(snap.mentions, live.mentions) } : live;
			}
			const open = this.activeId;
			if (open && this.readStates[open]) next[open] = this.readStates[open];
			else if (open) delete next[open];
			this.readStates = next;
		} catch {
			/* the badges stay as they are */
		}
	}

	async loadParticipantChanges(conversationId: Id) {
		try {
			this.participantChanges[conversationId] = await this.backend.participantChanges(conversationId);
		} catch {
			/* what was read before stays */
		}
	}

	async loadRequestTexts(conversationId: Id) {
		try {
			this.requestTexts[conversationId] = await this.backend.requestTexts(conversationId);
		} catch {
			/* what was read before stays */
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
			const text = plainText(e);
			this.error =
				isDenied(e) && this.communityOf(conversationId)
					? pinned ? PIN_DENIED_TEXT : UNPIN_DENIED_TEXT
					: `Could not ${pinned ? 'pin' : 'unpin'} the message: ${text}`;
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
			if (!page.messages.some((m) => m.id === messageId)) {
				this.error = 'That message is no longer available.';
				return false;
			}
			conv.messages = page.messages;
			conv.hasMore = page.hasMore;
			conv.hasNewer = page.hasMoreAfter ?? false;
			conv.loaded = true;
			this.stale.delete(conversationId);
			return true;
		} catch (e) {
			this.error = plainText(e);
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
		this.stale.delete(conversationId);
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
			const blob = await this.backend.downloadAttachment(conversationId, a);
			this.files.previewDone(a.id, { url: URL.createObjectURL(blob) });
		} catch (e) {
			this.files.previewDone(a.id, { error: plainText(e) });
		}
		this.filesTick++;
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
	async saveFile(conversationId: Id, a: Attachment) {
		if (!this.files.beginSave(a.id)) return;
		this.filesTick++;
		try {
			const blob = await this.backend.downloadAttachment(conversationId, a);
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = safeFileName(a.name);
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 10_000);
			this.files.saveDone(a.id, {});
		} catch (e) {
			this.files.saveDone(a.id, { error: plainText(e) });
		}
		this.filesTick++;
	}

	/** The URL of a picture once loaded; the first ask fetches it. Letters show until then. */
	pictureUrl(ref: PictureRef): string | undefined {
		void this.pictureEpoch;
		const key = JSON.stringify(ref);
		if (this.pictureCache.request(key)) {
			void this.fetchPicture(ref)
				.then((url) => this.pictureCache.loaded(key, url))
				.then(() => {
					this.pictureUrls[key] = this.pictureCache.get(key) ?? '';
				});
		}
		return this.pictureUrls[key];
	}

	/** A new URL of the picture, or `null`. An emoji's that is there already by its digest is
	 * reused; a file that fails does not stand for another. */
	private fetchPicture(ref: PictureRef): Promise<string | null> {
		const load = () =>
			this.backend
				.loadPicture(ref)
				.then((blob) => (blob ? URL.createObjectURL(blob) : null))
				.catch(() => null);
		const digest = this.sharedDigest(ref);
		if (!digest) return load();
		const first = this.emojiByDigest.get(digest);
		const mine: Promise<string | null> = first ? first.then((url) => url ?? load()) : load();
		if (!first) this.emojiByDigest.set(digest, mine);
		void mine.then((url) => {
			if (url) this.emojiByDigest.set(digest, mine);
			else if (this.emojiByDigest.get(digest) === mine) this.emojiByDigest.delete(digest);
		});
		return mine;
	}

	/** The digest the picture of `ref` is known by, if it is drawn from what came with it (the
	 * conversation's own emoji come from its community, whatever was sent). */
	private sharedDigest(ref: PictureRef): string | undefined {
		if (!('emoji' in ref) || !ref.pictures?.length) return undefined;
		const own = this.communityOf(ref.conversation);
		if (own && this.expressions[own]?.emoji.some((e) => e.id === ref.emoji)) return undefined;
		const [first, ...rest] = ref.pictures;
		return rest.every((p) => p.digest === first.digest) ? first.digest : undefined;
	}

	/** Lets go of every picture (signing out). */
	private releasePictures() {
		for (const url of new Set(Object.values(this.pictureUrls))) if (url) URL.revokeObjectURL(url);
		this.pictureCache = new PictureCache();
		this.pictureUrls = {};
		this.emojiByDigest.clear();
	}

	/** Whether the picture was asked for and there is none. */
	pictureFailed(ref: PictureRef): boolean {
		return this.pictureUrls[JSON.stringify(ref)] === '';
	}

	setReply(conversationId: Id, messageId: Id | undefined) {
		this.replyTo[conversationId] = messageId;
	}

	notifyTyping(conversationId: Id) {
		if (isDraft(conversationId)) return;
		if (this.throttle.shouldSend(conversationId, Date.now())) void this.backend.sendTyping(conversationId).catch(() => {});
	}

	// --- events ----------------------------------------------------------

	private applyUpdate(message: Message) {
		const conv = this.conversations[message.conversationId];
		if (!conv) return;
		conv.messages = conv.messages.map((m) => (m.id === message.id ? { ...message, nonce: m.nonce } : m));
	}

	/** The conversation that holds a message an event names by channel: a thread's messages are
	 * named by their channel in edits, deletes and reactions. */
	private holder(conversationId: Id, messageId: Id): Id {
		if (this.conversations[conversationId]?.messages.some((m) => m.id === messageId)) return conversationId;
		for (const t of this.threads.list.of(conversationId)) {
			if (this.conversations[t.id]?.messages.some((m) => m.id === messageId)) return t.id;
		}
		return conversationId;
	}

	/** Notes for running refreshes that an event touched a message. One that changed a message
	 * that is not loaded has nothing to keep: the conversation is listed once more. */
	private touch(conversationId: Id, messageId: Id, kind: keyof Touched) {
		for (const [id, touched] of this.refreshing) {
			if (id !== conversationId && this.threads.list.find(id)?.channelId !== conversationId) continue;
			touched[kind].add(messageId);
			const loaded = this.conversations[this.holder(conversationId, messageId)]?.messages.some((m) => m.id === messageId);
			if ((kind === 'changed' || kind === 'reacted') && !loaded) this.markStale(id);
		}
	}

	/** `page`, with the messages that could be read while it was on its way. */
	private withLate(page: Message[]): Message[] {
		return page.map((m) => this.lateForPage.get(m.id) ?? m);
	}

	private forgetLate(conversationId: Id) {
		for (const [id, m] of this.lateForPage) if (m.conversationId === conversationId) this.lateForPage.delete(id);
	}

	/** A message that waited for its keys can be read: it takes the place of the waiting one. */
	private readLate(m: Message) {
		this.learnAuthors([m]);
		this.refreshExpressionsFor(m);
		this.refreshing.get(m.conversationId)?.changed.add(m.id);
		const conv = this.conversations[this.holder(m.conversationId, m.id)];
		if (conv) conv.messages = conv.messages.map((x) => (x.id === m.id ? m : x));
		// A page on its way may still have it as it was.
		if (conv?.loading && !conv.messages.some((x) => x.id === m.id)) this.lateForPage.set(m.id, m);
		if (this.isWatched(m.conversationId)) this.startPreviews(m.conversationId);
		// Still to be told of: that is done with what it says now.
		if (this.rewrite(m)) return;
		// It was counted when it arrived, but a mention could not be seen then.
		const state = this.readStates[m.conversationId];
		if (m.authorId === this.meId || this.isHidden(m) || m.inThread || !state?.unread || m.id <= (state.lastReadId ?? '') || countedIn(state, m.id)) return;
		const community = this.communityOf(m.conversationId);
		const mine = community ? this.roster[community]?.members.find((x) => x.userId === this.meId) : undefined;
		if (!mentionsUser(m.content, this.meId ?? '', mine?.roleIds ?? [])) return;
		this.readStates = { ...this.readStates, [m.conversationId]: { ...state, mentions: state.mentions + 1 } };
		this.prefs.notify(m, this.conversationTitle(m.conversationId));
	}

	/** The community of a message; a thread that is not listed yet says its channel. */
	private messageCommunity(m: Message): Id | undefined {
		return this.communityOf(m.conversationId) ?? (m.channelId ? this.communityOf(m.channelId) : undefined);
	}

	/** Whether what is known of a message's community is still to come. */
	private awaited(community: Id | undefined): boolean {
		return this.held.size > 0 && (!community || (this.held.has(community) && !this.roster[community]));
	}

	/** A newer form of a message that still waits to be told of. */
	private rewrite(m: Message): boolean {
		const waiting = this.unannounced.get(m.id);
		if (waiting) waiting.m = m;
		return !!waiting;
	}

	/** Another device of this account has read up to `at`: the badge goes when that is the newest
	 * message, known from the read states, from what came in or from what is loaded. `mentions` is
	 * the count of the server, which may know of a mention that has yet to be counted here. */
	private readElsewhere(conversationId: Id, at: Id | null, mentions: number) {
		const state = this.readStates[conversationId];
		// A late, older position changes nothing.
		if (!at || (state?.lastReadId && at < state.lastReadId)) return;
		const loaded = this.conversations[conversationId]?.messages.findLast((m) => !m.id.startsWith('pending:'))?.id;
		const all = [state?.newestId, this.newest.get(conversationId), loaded].every((id) => !id || at >= id);
		this.readStates = {
			...this.readStates,
			[conversationId]: { ...state, conversationId, lastReadId: at, unread: all ? 0 : (state?.unread ?? 0), mentions: Math.min(state?.mentions ?? 0, mentions) }
		};
	}

	/** What was read elsewhere is not told of any more. */
	private forgetRead(conversationId: Id, lastRead: Id | null) {
		for (const [id, { m }] of this.unannounced) {
			if (m.conversationId === conversationId && lastRead && id <= lastRead) this.unannounced.delete(id);
		}
	}

	/** Counts the mentions and notifies for the messages whose community is in now: once for each
	 * conversation, for the newest that the settings let through. Those of a community that did not
	 * load are dropped. */
	private announce() {
		const byConversation = new Map<Id, Message[]>();
		for (const [id, { m, counted }] of this.unannounced) {
			const community = this.messageCommunity(m);
			if (this.awaited(community)) continue;
			this.unannounced.delete(id);
			const roster = community ? this.roster[community] : undefined;
			const state = this.readStates[m.conversationId];
			if (!roster || (state?.lastReadId && id <= state.lastReadId) || this.isHidden(m)) continue;
			const roles = roster.members.find((x) => x.userId === this.meId)?.roleIds ?? [];
			// A thread's messages are not counted here.
			if (!counted && !countedIn(state, id) && !m.inThread && m.authorId !== this.meId && state?.unread && mentionsUser(m.content, this.meId ?? '', roles)) {
				this.readStates = { ...this.readStates, [m.conversationId]: { ...state, mentions: state.mentions + 1 } };
			}
			const list = byConversation.get(m.conversationId);
			if (list) list.push(m);
			else byConversation.set(m.conversationId, [m]);
		}
		for (const [id, list] of byConversation) list.reverse().some((m) => this.prefs.notify(m, this.conversationTitle(id)));
	}

	/** `by`: who signed the edit, if it came from the server. It changes no message of anybody else.
	 * An edit can add a mark for its device. It takes none away: `message.checked` does that. */
	private applyEdit(conversationId: Id, messageId: Id, content: string, by?: Id, device?: DeviceMark) {
		const conv = this.conversations[this.holder(conversationId, messageId)];
		const shown = conv?.messages.find((m) => m.id === messageId);
		if (by && shown && shown.authorId !== by) return;
		const waiting = this.unannounced.get(messageId);
		if (waiting && (!by || waiting.m.authorId === by)) this.rewrite({ ...waiting.m, content });
		this.touch(conversationId, messageId, 'changed');
		if (!conv) return;
		conv.messages = conv.messages.map((m) =>
			m.id === messageId
				? { ...m, content, editedAt: Date.now(), delivery: 'sent', problem: undefined, waiting: undefined, device: worse(m.device, device) }
				: m
		);
	}

	/** What to say about the device of a message. A mark may have come before the page, pin or search
	 * hit that shows the message, so this asks for it when it is drawn. */
	deviceMark(m: Message): DeviceMark | undefined {
		return worse(m.device, this.marks.get(`${m.channelId ?? m.conversationId} ${m.id}`));
	}

	/** Whether the author approved the device of a message is known now, or could not be found out. */
	private applyCheck(conversationId: Id, messageId: Id, device?: DeviceMark) {
		const key = `${conversationId} ${messageId}`;
		this.marks.delete(key);
		if (device) this.marks.set(key, device);
		// The oldest goes: by now its message is shown with it.
		if (this.marks.size > MAX_MARKS) this.marks.delete(this.marks.keys().next().value!);
		this.touch(conversationId, messageId, 'checked');
		const conv = this.conversations[this.holder(conversationId, messageId)];
		if (conv) conv.messages = conv.messages.map((m) => (m.id === messageId ? { ...m, device } : m));
		if (this.pins[conversationId]) {
			this.pins[conversationId] = this.pins[conversationId].map((p) =>
				p.message.id === messageId ? { ...p, message: { ...p.message, device } } : p
			);
		}
	}

	private applyDelete(conversationId: Id, messageId: Id) {
		this.touch(conversationId, messageId, 'deleted');
		this.unannounced.delete(messageId);
		const conv = this.conversations[this.holder(conversationId, messageId)];
		if (conv) conv.messages = conv.messages.filter((m) => m.id !== messageId);
	}

	handleEvent(e: BackendEvent) {
		switch (e.type) {
			case 'message.created': {
				const m = e.message;
				if (!m.inThread && !m.id.startsWith('pending:') && m.id > (this.newest.get(m.conversationId) ?? '')) this.newest.set(m.conversationId, m.id);
				// The message of a request may have become readable: its kept text then goes.
				if (this.requestTexts[m.conversationId]?.length) void this.loadRequestTexts(m.conversationId);
				if (e.late) {
					this.readLate(m);
					break;
				}
				this.typing.clear(m.conversationId, m.authorId);
				const conv = this.conversations[m.conversationId];
				this.learnAuthors([m]);
				this.refreshExpressionsFor(m);
				this.refreshing.get(m.conversationId)?.changed.add(m.id);
				if (m.nonce && m.authorId === this.meId && m.delivery === 'sent') this.outbox.delete(m.nonce);
				if (m.inThread) {
					const open = this.isWatched(m.conversationId);
					if (open && !this.attended) this.unseen.add(m.conversationId);
					this.threads.onMessage(m, open && this.attended, this.isHidden(m));
				}
				// After a jump the loaded page is not at the end: a newer message would leave a gap.
				if (conv && !conv.hasNewer) conv.messages = insertMessage(conv.messages, m);
				if (conv && this.isWatched(m.conversationId)) this.startPreviews(m.conversationId);
				const dm = this.dms.find((d) => d.id === m.conversationId);
				if (dm) dm.lastMessageAt = Math.max(dm.lastMessageAt, m.createdAt);
				// Read already: what was held back at the start may be.
				const readTo = this.readStates[m.conversationId]?.lastReadId;
				const read = !!readTo && m.id <= readTo;
				const community = this.messageCommunity(m);
				const mine = community ? this.roster[community]?.members.find((x) => x.userId === this.me?.id) : undefined;
				// Of a community that is not in yet, it is not known whether it is muted, nor the roles.
				const later = !read && !dm && this.awaited(community);
				if (later) this.unannounced.set(m.id, { m, counted: mentionsUser(m.content, this.me?.id ?? '', mine?.roleIds ?? []) });
				if (!read && m.authorId !== this.me?.id && !m.inThread && !this.isHidden(m)) {
					this.readStates = applyIncoming(this.readStates, m, {
						activeId: this.isWatched(m.conversationId) ? m.conversationId : this.activeId,
						selfId: this.me?.id ?? '',
						selfRoles: mine?.roleIds ?? []
					});
				}
				if (this.isWatched(m.conversationId) && !m.inThread) this.markConversationRead(m.conversationId);
				if (!read && !later) this.prefs.notify(m, this.conversationTitle(m.conversationId));
				break;
			}
			case 'thread.read':
				this.forgetRead(e.threadId, e.lastRead);
				this.threads.onEvent(e);
				break;
			case 'thread.changed':
			case 'thread.removed':
				this.threads.onEvent(e);
				break;
			case 'reaction.changed': {
				this.touch(e.conversationId, e.messageId, 'reacted');
				const m = this.conversations[this.holder(e.conversationId, e.messageId)]?.messages.find((x) => x.id === e.messageId);
				if (m && this.meId) m.reactions = applyReactionEvent(m.reactions, e, this.meId);
				if (m?.reactions) for (const r of m.reactions) delete this.reactors[`${m.id} ${reactionKey(r)}`];
				break;
			}
			case 'expressions.changed':
				void this.loadExpressions(e.communityId);
				for (const id of Object.keys(this.usable)) void this.loadUsableEmoji(id);
				break;
			case 'commands.updated':
				// The commands of the community's bots, as they are now (a bot replaces its earlier ones).
				this.commands[e.communityId] = [...(this.commands[e.communityId] ?? []).filter((c) => c.bot !== e.bot), ...e.commands];
				break;
			case 'webhooks.changed':
				void this.manage.webhooksChanged(e.communityId);
				break;
			case 'participants.changed':
				void this.loadParticipantChanges(e.conversationId);
				break;
			case 'pins.changed':
				// Someone pinned or unpinned: the list of a channel that was looked at is read again.
				if (this.pins[e.conversationId] || this.activeId === e.conversationId) void this.loadPins(e.conversationId);
				break;
			case 'read.updated':
				this.forgetRead(e.conversationId, e.lastReadId);
				this.readElsewhere(e.conversationId, e.lastReadId, e.mentions);
				break;
			case 'message.updated':
				this.touch(e.message.conversationId, e.message.id, 'changed');
				this.rewrite(e.message);
				this.applyUpdate(e.message);
				break;
			case 'message.deleted':
				delete this.edits[`${e.conversationId}/${e.messageId}`];
				this.applyDelete(e.conversationId, e.messageId);
				break;
			case 'typing':
				if (e.userId === this.me?.id) break;
				this.typing.note(e.conversationId, e.userId, Date.now());
				this.tick = Date.now();
				setTimeout(() => (this.tick = Date.now()), TYPING_TIMEOUT + 50);
				break;
			case 'presence':
				// `offline` about this account, which did not choose it, is the news of its own break.
				if (e.userId === this.meId && e.presence === 'offline' && readOwnStatus(e.userId) !== 'offline') break;
				this.presenceSeen.set(e.userId, e.presence);
				if (this.users[e.userId]) this.users[e.userId].presence = e.presence;
				break;
			case 'profile.updated':
				this.own.apply(e.profile);
				break;
			case 'status':
				this.statuses[e.userId] = e.status;
				this.tick = Date.now();
				break;
			case 'channel.created':
				this.putChannel(e.channel);
				break;
			case 'conversation.created':
				if (!this.dms.some((d) => d.id === e.conversation.id)) this.dms = [e.conversation, ...this.dms];
				this.dmsChanged();
				for (const id of e.conversation.memberIds) if (!this.users[id]) this.adopt(this.placeholder(id));
				// Opened another way (a reading of the inbox): nothing is left to answer.
				this.dmRequests = this.dmRequests.filter((r) => r.conversationId !== e.conversation.id);
				break;
			case 'conversation.pending': {
				const dm = this.dms.find((d) => d.id === e.conversationId);
				if (dm) dm.pending = e.pending.filter((p) => p !== this.meId);
				break;
			}
			case 'conversation.personas': {
				const dm = this.dms.find((d) => d.id === e.conversationId);
				if (!dm) break;
				this.keepSeenDm(dm);
				dm.personas = e.personas;
				dm.myPersona = e.myPersona;
				if (e.memberIds) dm.memberIds = e.memberIds;
				break;
			}
			case 'message.edited':
				this.applyEdit(e.conversationId, e.messageId, e.content, e.authorId, e.device);
				break;
			case 'message.checked':
				this.applyCheck(e.conversationId, e.messageId, e.device);
				break;
			case 'community.created':
				this.structure[e.community.id] = { categories: e.categories, channels: e.channels, voice: e.voice };
				if (!this.communities.some((c) => c.id === e.community.id)) {
					this.communities = [...this.communities, e.community];
					this.prefs.syncRail();
					void this.loadCommunity(e.community.id);
					void this.syncPush();
				}
				break;
			case 'community.removed':
				this.dropCommunity(e.communityId, e.reason);
				break;
			case 'readers.changed':
				this.readersRev++;
				break;
			case 'community.changed':
				void this.loadCommunity(e.communityId);
				break;
			case 'channel.deleted': {
				const s = this.structure[e.communityId];
				if (s) s.channels = s.channels.filter((c) => c.id !== e.channelId);
				this.failedThreads.delete(e.channelId);
				break;
			}
			case 'dm.request':
				if (!this.dmRequests.some((r) => r.id === e.request.id)) this.dmRequests = [...this.dmRequests, e.request];
				break;
			case 'rail.changed':
				this.prefs.railChanged(e.layout, e.pins);
				break;
			case 'notif.changed':
				this.prefs.notif.apply({ scope: e.scope, id: e.id, setting: { level: e.level, mutedUntil: e.mutedUntil } });
				void this.syncPush();
				break;
			case 'receipt':
				this.prefs.receipts.apply(e.conversationId, e.userId, e.upTo, e.at);
				break;
			case 'connection': {
				// Another server's connection does not say whether this app is online.
				const host = e.home === false && e.host ? e.host : '';
				if (!host) this.connected = e.connected;
				if (!e.connected) {
					this.lost.add(host);
					if (host) this.downHosts[host] = true;
					break;
				}
				if (host) delete this.downHosts[host];
				this.stopRetrying();
				// The blocks are kept by the home server.
				if (!host) void this.loadBlocks();
				if (this.lost.delete(host) && e.resumed === false) {
					// The resync loads the home server's lists itself.
					if (!host) this.listsFailed = false;
					this.resync(host);
				} else {
					void this.refreshReads();
					void this.retryFailed();
				}
				break;
			}
			case 'host.unavailable':
				this.downHosts[e.host] = true;
				this.addUnreached(e.host, e.communityIds);
				this.prefs.syncRail();
				break;
			case 'host.available':
				delete this.downHosts[e.host];
				this.reloadHost(e.host);
				break;
			case 'session.ended':
				this.sessionEnded = e.message;
				void closeShown().catch(() => {});
				void clearTold().catch(() => {});
				break;
			case 'signed.out':
				// The statement ends this session too, should the end not have been told.
				this.sessionEnded ??= 'Your session on this device has ended.';
				void closeShown().catch(() => {});
				void clearTold().catch(() => {});
				this.devices.event(e);
				break;
			case 'signouts.pending':
			case 'backup.changed':
				this.devices.event(e);
				break;
			case 'approval.changed':
			case 'approval.code':
			case 'signin.new':
			case 'signin.approved':
			case 'signin.refused':
				this.approval.event(e);
				break;
		}
	}

	/** What a notification of a message calls its conversation: `#channel`, or the DM's title. */
	private conversationTitle(conversationId: Id): string {
		const thread = this.threads.list.find(conversationId);
		if (thread) return `${thread.name} - ${this.conversationTitle(thread.channelId)}`;
		const dm = this.dm(conversationId);
		if (dm) return this.dmTitle(dm);
		for (const [community, s] of Object.entries(this.structure)) {
			const ch = s.channels.find((c) => c.id === conversationId);
			if (ch) return `#${ch.name} - ${this.community(community)?.name ?? ''}`;
		}
		return 'Harmony';
	}

	/** The chats of a notice: the first by name, and how many more. */
	private chatNames(ids: Id[]): string | undefined {
		if (!ids.length) return undefined;
		const first = this.conversationTitle(ids[0]!);
		return ids.length === 1 ? first : `${first} and ${ids.length - 1} more`;
	}

	/** Asks whether something keeps this device from sending in the chat. */
	async loadHold(conversationId: Id): Promise<void> {
		if (isDraft(conversationId)) return;
		this.holds[conversationId] = await this.backend.held(conversationId).catch(() => this.holds[conversationId] ?? null);
	}

	private placeholder(id: Id): User {
		return { id, handle: id, displayName: this.userName(id), presence: 'offline' };
	}

	/** Accepts a message request: the conversation opens. */
	async acceptDmRequest(id: Id): Promise<DirectConversation> {
		const dm = await this.backend.acceptDmRequest(id);
		this.dmRequests = this.dmRequests.filter((r) => r.id !== id);
		this.handleEvent({ type: 'conversation.created', conversation: dm });
		void this.loadRequestTexts(dm.id);
		return dm;
	}

	// --- communities -----------------------------------------------------

	async createCommunity(name: string): Promise<Community> {
		const c = await this.backend.createCommunity(name);
		await this.loadCommunity(c.id);
		// The live event may have added it already.
		if (!this.communities.some((x) => x.id === c.id)) this.communities = [...this.communities, c];
		this.prefs.syncRail();
		return c;
	}

	/** Creates a community on the home server (`host` empty) or on another server. */
	async createCommunityOn(name: string, host: string | null): Promise<Community> {
		const c = await this.backend.createCommunityOn(name, host);
		await this.loadCommunity(c.id);
		if (!this.communities.some((x) => x.id === c.id)) this.communities = [...this.communities, c];
		this.prefs.syncRail();
		return c;
	}

	/** What the account may do in a community; nothing until it is loaded. */
	permsOf(communityId: Id): ModPerms {
		return this.perms[communityId] ?? NO_PERMS;
	}

	async createChannel(communityId: Id, name: string, categoryId: Id | null, opts?: { kind?: 'text' | 'announcement' | 'forum' | 'voice'; topic?: string }): Promise<Channel> {
		const ch = await this.backend.createChannel(communityId, name, categoryId, opts);
		if (ch.kind === 'voice') {
			await this.loadCommunity(communityId);
			return ch;
		}
		if (!this.structure[communityId]?.channels.some((c) => c.id === ch.id)) this.putChannel(ch);
		return ch;
	}

	/** Adds a new channel once: the answer to who made it and the event come in either order. */
	private putChannel(ch: Channel) {
		const list = this.structure[ch.communityId]?.channels;
		if (!list) return;
		const at = list.findIndex((c) => c.id === ch.id);
		if (at < 0) list.push(ch);
		else list[at] = ch;
	}

	/** Accepts a personal invite link: the chat with the inviter opens. */
	async joinDmInvite(code: string, host?: string | null): Promise<DirectConversation> {
		const dm = await this.backend.acceptDmInvite(code, host);
		if (!this.dm(dm.id)) this.handleEvent({ type: 'conversation.created', conversation: dm });
		return dm;
	}

	async joinInvite(code: string): Promise<Community> {
		const c = await this.backend.acceptInvite(code);
		if (!this.communities.some((x) => x.id === c.id)) {
			await this.loadCommunity(c.id);
			this.communities = [...this.communities, c];
			this.prefs.syncRail();
		}
		return c;
	}

	toggleCategory(id: Id) {
		this.collapsed[id] = !this.collapsed[id];
	}

	// --- sessions, preferences -------------------------------------------

	async loadSessions() {
		this.sessions = await this.backend.listSessions();
		await this.devices.sessionsListed(this.sessions);
	}


	/** The line under a name: the custom status, else the activity. */
	statusLineOf(id: Id): string | null {
		void this.tick;
		const s = this.statuses[id];
		return s ? statusLine(s, Date.now()) : null;
	}

	/** The line under a name as emoji and text. */
	statusPartsOf(id: Id) {
		void this.tick;
		const s = this.statuses[id];
		return s ? statusParts(s, Date.now()) : null;
	}

	/** The picture of a community emoji in a status: from its community if this account is in it,
	 * else from the server whose status named it. */
	statusPictureRef(emoji: StatusEmoji): PictureRef | undefined {
		if (!('custom' in emoji)) return undefined;
		const { communityId, id, host } = emoji.custom;
		return { community: this.community(communityId) ? communityId : (host ?? communityId), expression: id };
	}

	/** The server of a status emoji's community, if it is not the own one. */
	statusEmojiHost(emoji: StatusEmoji): string | undefined {
		return ('custom' in emoji && this.hostOfCommunity(emoji.custom.communityId)) || undefined;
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

	/** `conversationId` is where it was opened from when that is not a community: the persona
	 * presented there is what the page shows. `near` is what was pressed: the page opens beside it. */
	openProfile(userId: Id, communityId?: Id, conversationId?: Id, near?: Edges) {
		const place = !communityId && conversationId ? this.placeOf(conversationId) : undefined;
		this.profileOpen = { userId, ...(communityId ? { communityId } : {}), ...(place ? { place } : {}), ...(near ? { near } : {}) };
		void this.loadBlocks();
	}

	private dropCommunity(communityId: Id, reason: string) {
		const gone = this.community(communityId);
		for (const c of this.structure[communityId]?.channels ?? []) this.failedThreads.delete(c.id);
		this.failedParts.delete(communityId);
		delete this.loadFailed[communityId];
		this.communities = this.communities.filter((c) => c.id !== communityId);
		this.prefs.syncRail();
		void this.syncPush();
		// Told once: the event of a community left from here comes after it is gone.
		if (!gone || this.shownCommunity !== communityId) return;
		this.shownCommunity = null;
		this.goHome++;
		const text = removedText(reason, gone.name);
		if (text) this.note(text);
	}

	async leaveCommunity(communityId: Id) {
		this.leaveAsk = null;
		try {
			await this.backend.leaveCommunity(communityId);
			this.dropCommunity(communityId, 'left');
		} catch (e) {
			this.error = plainText(e);
		}
	}

	isBlocked(userId: Id): boolean {
		return this.blocked.includes(userId);
	}

	async loadBlocks(): Promise<void> {
		const rev = this.blocksRev;
		try {
			const blocked = await this.backend.listBlocks();
			// Overtaken by a change made here: the answer may lack it, so ask again.
			if (rev !== this.blocksRev) return await this.loadBlocks();
			this.blocked = blocked;
			this.blocksFailed = false;
		} catch {
			// The list from before stays until it is read.
			if (!this.blocksFailed) this.freshFailure();
			this.blocksFailed = true;
			this.scheduleRetry();
		}
	}

	/** A block was made somewhere else than here: the list is read again. */
	blocksChanged(): Promise<void> {
		this.blocksRev++;
		return this.loadBlocks();
	}

	askBlock(userId: Id, place?: Id) {
		this.blockAsk = userId;
		this.blockPlace = place;
	}

	/** The name of who the question is about. */
	blockName(): string | undefined {
		return this.blockAsk ? this.shownIn(this.blockPlace, this.blockAsk).name : undefined;
	}

	async block(userId: Id) {
		this.blockAsk = null;
		try {
			await this.backend.block(userId);
			this.blocksRev++;
			if (!this.isBlocked(userId)) this.blocked = [...this.blocked, userId];
		} catch (e) {
			this.error = plainText(e);
		}
	}

	async unblock(userId: Id) {
		try {
			await this.backend.unblock(userId);
			this.blocksRev++;
			this.blocked = this.blocked.filter((u) => u !== userId);
		} catch (e) {
			this.error = plainText(e);
		}
	}

	/** What logging out would lose, asked anew each time. */
	logoutRisk(): Promise<LogoutRisk> {
		return askLogoutRisk({
			others: () => this.backend.otherApprovedDevices(),
			backup: () => this.backend.backupStatus(),
			upload: () => this.backend.backUpKeys()
		});
	}

	/** A new icon or banner of a community: the pictures are fetched again. */
	forgetCommunityPictures(communityId: Id) {
		for (const key of this.pictureCache.forget((k) => k.includes(`"community":${JSON.stringify(communityId)}`) && !k.includes('expression'))) {
			delete this.pictureUrls[key];
		}
		this.pictureEpoch++;
	}

	/** The own profile is another: its name and pictures show everywhere. */
	ownChanged(now: OwnProfile, before: OwnProfile | null) {
		const me = this.meId;
		if (!me) return;
		this.profileNames[me] = now.displayName;
		if (this.users[me]) this.users[me].displayName = now.displayName;
		if (before?.fields.avatar !== now.fields.avatar || before?.fields.banner !== now.fields.banner) this.forgetPictures(me);
	}

	/** Asks for the name of somebody's profile again. */
	forgetName(id: Id) {
		this.nameAsked.delete(id);
		delete this.profileNames[id];
		this.wantName(id);
	}

	/** A new avatar or banner of somebody: pictures of theirs are fetched again. */
	forgetPictures(userId: Id) {
		for (const key of this.pictureCache.forget((k) => k.includes(`"user":${JSON.stringify(userId)}`))) {
			delete this.pictureUrls[key];
		}
	}

	async setPresence(p: Presence) {
		try {
			await this.backend.setPresence(p);
		} catch (e) {
			// The status from before stays, and the corner goes on saying it.
			this.error = plainText(e);
			return;
		}
		if (!this.me) return;
		writeOwnStatus(this.me.id, p);
		this.ownChoice = p;
		this.presenceSeen.set(this.me.id, p);
		this.users[this.me.id].presence = p;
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
