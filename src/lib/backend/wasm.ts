// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { REFUSED_AS_TOO_LARGE, type FileLimit } from '../logic/files';
import type { Restored } from '../logic/backup';
import type { Brought, Backend, Unsubscribe } from './backend';
import { readOwnStatus } from '../logic/own-status';
import { creationPolicy, toAdminCommunity, toReport, toReportDetail, toAdminSettings, toAdminUser, toServer, toBot, toPersona, toSignupLink } from './wasm-admin';
import type { Lookup } from '../logic/write';
import { BlockedByRule, ContentGuard, blockedMessage } from './wasm-rules';
import type {
	SignedOutBy,
	LostReport,
	LostBackup,
	KeyRemoval,
	ApprovedDevice,
	AdminLinkInfo,
	AdminSettings,
	AdminUser,
	FederationPolicy,
	ServerInfo,
	ServerList,
	AdminCommunity,
	AdminCommunityList,
	OperatorReport,
	OperatorReportDetail,
	OperatorReportList,
	AdminUserDetail,
	BotCreated,
	BotInfo,
	CommandUse,
	KeyCreated,
	MemberList,
	PersonaInfo,
	PersonaMark,
	SignupLinkInfo,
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
	RequestText,
	Id,
	InvitePreview,
	Member,
	Message,
	MessagePage,
	BotCommand,
	CustomEmoji,
	EmojiGroup,
	Expressions,
	MdBlock,
	Sticker,
	NewMessage,
	DmInvite,
	DmPrivacy,
	NotifSettings,
	RailEntry,
	ReadReceipt,
	ReceiptSettings,
	PictureRef,
	ParticipantChange,
	Pin,
	Presence,
	ReadState,
	Role,
	Session,
	AccessLink,
	AccountInfo,
	OwnProfile,
	ProfileFields,
	ProfileScope,
	ProfileView,
	QrModules,
	SecurityInfo,
	SignInCode,
	SignInRequest,
	SignInNotice,
	User,
	AuditPage,
	ThreadEdit,
	ThreadInfo,
	ChannelPerms,
	CreationCheck,
	MemberAction,
	ModPerms,
	Overwrite,
	Placement,
	ReportAction,
	ReportItem,
	RolePatch,
	RoleSet,
	RuleSpec,
	WebhookInfo,
	UnavailableHost,
	Held
} from './types';
import type * as W from './wasm-api';
import { WasmVoiceEngine } from '../voice/engine';
import type { VoiceEngine } from '../voice/types';
import type { VoiceWireEvent } from '../voice/wire';
import type { UserStatus } from '../logic/status';
import { pushTargets, type PushTarget } from '../logic/push';
import {
	toCommunity,
	toDm,
	toDmRequest,
	isText,
	toEvents,
	profileNote,
	toOwnProfile,
	toWireFields,
	toBackupStatus,
	toSignedOut,
	toThread,
	toMembers,
	mayMentionEveryone,
	mayManageExpressions,
	toMessage,
	toPin,
	toReadStates,
	toSignIn,
	toStatus,
	fromStatus,
	toStructure,
	toEmoji,
	toEmojiGroup,
	toSticker,
	userOf
} from './wasm-map';
import {
	auditItem,
	colorBits,
	creationRefusal,
	fromRuleSpec,
	modPerms,
	overwritesOf,
	overwritesWire,
	reportItem,
	roleSet,
	toPolicy,
	toRuleSpec,
	toWebhook
} from './wasm-manage';
import { toDmInvite, toNotifSettings, toPrivacy, toReceiptSettings, toSetting } from './wasm-prefs';
import { draftOf } from '../logic/dm-draft';
import { keepPins, layout, pins, spaces } from './wasm-spaces';
import { parseDoc } from '../logic/markdown';
import { STUCK_MS, watchAnswer, type StuckTrace } from '../logic/rescue';
import { TabOwner, type TabEnv, type TakeState, type Unsent } from './owner';

/** What the backend needs of the browser, so a test can stand in for it. */
export interface BrowserEnv {
	/** The server's origin: the app is served by the home server. */
	origin: string;
	/** Keeps the started sign-in while the browser is at the identity provider
	 * (`sessionStorage`). */
	storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
	/** Leaves the page for `url`. */
	navigate(url: string): void;
	/** Opens `url` in a new tab (the page stays). */
	open?(url: string): void;
	/** Keeps a started confirmation for the browser's other windows (`localStorage`). */
	kept: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
	/** Opens `url` in a popup and resolves with the URL it came back to (`/auth/callback`), if
	 * it is an answer to this confirmation (`mine`). */
	confirmInPopup(url: string, mine: (url: string) => boolean): Promise<string>;
	fetch: typeof fetch;
	/** What says which tab runs the client; without it every tab does. */
	tabs?: TabEnv;
	/** Loads the page again. */
	reload(): void;
	/** Calls `listener` when the page is shown again after it was away for a while. */
	onBack?(listener: () => void): void;
	/** Calls `listener` when the client crashed. */
	onCrash?(listener: () => void): void;
	/** Whether the page is shown and the device online. */
	awake?(): boolean;
}

/** How long a profile is kept before it is asked for again. */
const PROFILE_TTL_MS = 5 * 60_000;
const LOGIN_KEY = 'harmony.login';
const CONFIRM_KEY = 'harmony.confirm';
/** A little less than the server's five minutes for a challenge. */
const CONFIRM_LIMIT = 280_000;
/** How long a proof is kept: the server wants the passkey used within the last two minutes. */
const PROOF_LIMIT = 90_000;
/** A started confirmation of a sensitive action, with its proof once it came back to a window
 * that nobody waited in. */
interface KeptConfirmation {
	saved: string;
	session: string;
	action: string;
	/** When it was started, or with a proof when that came. */
	at: number;
	proof?: string;
}
/** The secret of a pasted new-device link, proven once the sign-in is done (§4.2.7). */
const PAIR_KEY = 'harmony.pair';
const NOTE_KEY = 'harmony.signOutNote';
const SIGN_IN_CUT =
	'Harmony was opened in another tab before this one had finished signing in. If your account now lists a device you do not use, sign it out.';
/** When to ask the server again whether a session is over (the library wants 30 s in between). */
const ASK_AGAIN = 35_000;
/** How long the push registrations may take at a sign-out, and then the server in all. */
const PUSH_LIMIT = 3_000;
/** How long a closing client may take to store what it has. */
const CLOSE_LIMIT = 10_000;
/** How long leaving a call may take at a sign-out, or when another tab takes the client. */
const LEAVE_LIMIT = 3_000;
/** How long a hand-over waits for a start that is running. */
const START_LIMIT = 5_000;
const SIGN_OUT_LIMIT = 8_000;
const SESSION_OVER = 'Your session on this device has ended. Sign in again to continue.';
const PAIR_PARAM = 'harmony-pair';
const RETURN_KEY = 'harmony.returnTo';
/** The name of the session in the key store; one account per browser profile for now. */
const SESSION = 'default';
const CLIENT_HINT = 'Web browser';

/** What the user is told for the errors the app reacts to (`ChatErrorName`). */
const FRIENDLY: Record<string, string> = {
	VaultKeyWrong: 'That recovery code is not right. Check it and try again.',
	ChannelOpened:
		'This channel is no longer private, so nothing was sent. Send it again if everybody in the community may read it.',
	NoVault: 'Your account has no key backup.',
	VaultLocked: 'This device does not have the key backup yet.',
	NoPasskey: 'The key backup has no passkey of this site.',
	RootAlready: 'This device is already the one your account trusts first. Sign out and in again, then try again.',
	BackupReplaced:
		'That recovery code or passkey is from before a device was lost, so it cannot approve devices any more. Approve this device from another one, or choose "Continue without old messages"; the code still opens your older messages afterwards.',
	BackupKeyMissing:
		'The new key for your backup has not reached this device yet. Open Harmony on another of your devices, then try again.',
	BackupForeign:
		'The backup on the server is not the right one for your account, so nothing is saved to it. Delete it, then make a new one.',
	PrfUnavailable: 'The passkey could not be used.',
	SignInRefused: 'The sign-in was refused.',
	SignInExpired: 'The code expired. Try again for a new one.'
};

function friendly(e: unknown): Error {
	if (e instanceof Error) {
		const text = FRIENDLY[e.name];
		return text ? Object.assign(new Error(text), { name: e.name }) : e;
	}
	return new Error(String(e));
}

/** A wrong key of a passkey: the client library says the same about a code and a passkey, so
 * only the caller knows which one it was. */
function friendlyPasskey(e: unknown): Error {
	return e instanceof Error && e.name === 'VaultKeyWrong' ? new Error('That passkey does not open the key backup.') : friendly(e);
}

const toWrapper = (w: W.VaultWrapper): BackupWrapper => ({
	id: w.id,
	kind: w.kind === 'prf' ? 'passkey' : 'recoveryCode',
	...(w.rp_id ? { rpId: w.rp_id } : {}),
	createdAt: w.created_at
});

const notAvailable = (what: string) => Promise.reject(new Error(`${what} is not available in the web app yet.`));

/** What `work` gives, or undefined if it fails or takes longer than `ms`. */
async function within<T>(ms: number, work: Promise<T>): Promise<T | undefined> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), ms)));
	try {
		return await Promise.race([work.catch(() => undefined), late]);
	} finally {
		clearTimeout(timer);
	}
}

/** The conversation an event is about, if it is about one. */
function conversationOf(event: W.ChatEvent): Id | undefined {
	const e = event as { channel?: { id?: Id }; message?: { channel_id?: Id }; channel_id?: Id };
	return e.channel?.id ?? e.message?.channel_id ?? e.channel_id;
}

/** `dm` with every persona there taken as not checked. */
function unchecked(dm: DirectConversation, raw: W.Channel): DirectConversation {
	return { ...dm, personas: Object.fromEntries(Object.keys(raw.personas ?? {}).map((fid) => [fid, { pid: '', unchecked: true }])) };
}

/** The persona the signed-in user presents, also where its own check could not be made. */
function ownPid(marks: Record<Id, PersonaMark>, certs: Record<Id, unknown> | undefined, me: Id): string | undefined {
	const mark = marks[me];
	return mark && (mark.pid || (certs?.[me] as { statement?: { pid?: string } } | undefined)?.statement?.pid);
}

/** The status as the core takes it: what others see as offline is chosen as `invisible`. */
const wireStatus = (presence: Presence) => (presence === 'offline' ? 'invisible' : presence);

/**
 * The backend on the Harmony client library in the browser (`harmony-wasm`): the same
 * `ChatClient` the desktop app uses, so behaviour matches. Encryption stays inside it.
 */
export class WasmBackend implements Backend {
	private store?: W.WasmKeyStore;
	private session?: W.WasmSession;
	private ending?: ReturnType<typeof setTimeout>;
	/** The session whose end was told. */
	private told?: W.WasmSession;
	private chat?: W.WasmChat;
	private voiceEngine?: WasmVoiceEngine;
	private listeners = new Set<(e: BackendEvent) => void>();
	/** Events that came before anyone listened (the app subscribes once it has loaded). */
	private early: BackendEvent[] = [];
	private views = new Map<Id, W.CommunityView>();
	/** Messages that wait for keys, by channel: listed again when keys arrive (the desktop's
	 * `recheck_pending`). */
	private waiting = new Map<Id, Set<Id>>();

	/** The channel of each thread seen: the app treats a thread like a conversation (its id), the
	 * client library wants the channel and the thread. */
	private threadChan = new Map<Id, Id>();
	private pictures = new Map<string, Promise<Blob | null>>();
	/** The profiles asked for, one request per person (also in flight); a failure is forgotten. */
	private profiles = new Map<string, { at: number; asked: Promise<W.Profile | null> }>();
	/** Content rules by channel, for sending and reading. */
	private guard: ContentGuard;
	private owner: TabOwner;
	/** Another tab has the client, or wrote its encryption state. */
	private elsewhere = false;
	private tabListeners = new Set<(elsewhere: boolean) => void>();
	/** The store refused to write: only a fresh page can go on. */
	private stale = false;
	/** A start, a sign-in or a sign-out that runs, for a hand-over to wait for. */
	private starting?: Promise<void>;
	private signingIn?: Promise<void>;
	private signingOut?: Promise<unknown>;
	private take: TakeState = 'idle';
	private takeListeners = new Set<(state: TakeState) => void>();
	private unsent?: () => Unsent | undefined;

	constructor(
		private mod: W.HarmonyWasm,
		private env: BrowserEnv
	) {
		this.guard = new ContentGuard(mod, (channel) => this.client().contentRules(channel));
		this.owner = new TabOwner(env.tabs, env.storage, {
			handOver: () => void this.handOver(),
			lost: () => this.lost(),
			elsewhere: (value) => this.setElsewhere(value),
			taking: (state) => this.setTake(state),
			// A sign-out has already taken the keys: nothing to ask about.
			unsent: () => (this.signingOut ? undefined : this.unsent?.()),
			signingIn: () => !!this.signingIn
		});
		// A phone stops a page that is not shown, and what was on its way then may be lost.
		env.onBack?.(() => {
			void this.recheck();
			const chat = this.chat;
			if (chat) this.expect(chat.keysFree(), 'back');
		});
		env.onCrash?.(() => void this.crash());
	}

	// --- a client that has stopped -------------------------------------------

	private stuckListener?: (trace: StuckTrace) => boolean;

	watchStuck(listener: (trace: StuckTrace) => boolean): void {
		this.stuckListener = listener;
	}

	reload(): void {
		this.env.reload();
	}

	private crashed = false;

	/** Nothing works after a crash: at once, or when the call it would end is over. */
	private async crash(): Promise<void> {
		if (this.crashed) return;
		this.crashed = true;
		if (!(await this.stuck('crash'))) this.expect(new Promise(() => {}), 'crash');
	}

	private expect(answer: Promise<unknown>, why: StuckTrace['why']): void {
		const chat = this.chat;
		watchAnswer(answer, () => this.env.awake?.() ?? true, () => this.chat !== chat || this.stuck(why));
	}

	/** Tells of a client that does not answer; whether something was done about it. */
	private async stuck(why: StuckTrace['why']): Promise<boolean> {
		const ask = async () => this.chat?.waiting();
		const client = await Promise.race([
			ask().catch(() => undefined),
			new Promise<undefined>((r) => setTimeout(() => r(undefined), 1000))
		]);
		// A send that waits for something else than the keys goes on by itself: only told.
		if (why === 'send' && client && !client.sends.some((s) => s.at === 'keys' && s.here >= STUCK_MS)) {
			// Some send may have begun to wait only now.
			if (client.sends.length === 0 || client.sends.some((s) => s.at === 'keys')) return false;
			console.warn('A message is slow:', JSON.stringify(client));
			return true;
		}
		return this.stuckListener?.({ why, client }) ?? false;
	}

	// --- one tab runs the client -------------------------------------------

	watchTab(listener: (elsewhere: boolean) => void): void {
		this.tabListeners.add(listener);
		if (this.elsewhere) listener(true);
	}

	watchTake(listener: (state: TakeState) => void): void {
		this.takeListeners.add(listener);
		if (this.take !== 'idle') listener(this.take);
	}

	onUnsent(provider: () => Unsent | undefined): void {
		this.unsent = provider;
	}

	useHere(anyway?: boolean): void {
		if (this.stale) this.env.reload();
		else void this.owner.take({ anyway });
	}

	cancelUse(): void {
		this.owner.cancel();
	}

	private setTake(state: TakeState) {
		this.take = state;
		for (const l of this.takeListeners) l(state);
	}

	private setElsewhere(value: boolean) {
		this.elsewhere = value;
		for (const l of this.tabListeners) l(value);
	}

	/** Takes the client out of use and stops it, waiting until its state is stored. */
	private async dropClient(): Promise<void> {
		clearTimeout(this.ending);
		const chat = this.chat;
		this.chat = undefined;
		this.session = undefined;
		this.voiceEngine = undefined;
		// `async`: a crashed module throws at the call itself.
		if (chat) await within(CLOSE_LIMIT, (async () => chat.close())());
	}

	/** Another tab asked for the client. A fresh page then waits for it to be given back. */
	private async handOver(): Promise<void> {
		try {
			// A sign-out has its own limits, and takes the device's key away: not to be cut off.
			await this.signingOut?.catch(() => {});
			// Nor a sign-in: its device would be left on the account.
			if (this.signingIn) await within(START_LIMIT, this.signingIn);
			const voice = this.voiceEngine;
			if (voice) await within(LEAVE_LIMIT, (async () => voice.leave())());
			// The client of a start that runs is closed by the start itself.
			if (this.starting) await within(START_LIMIT, this.starting);
			await this.dropClient();
		} finally {
			// Whatever failed: a tab that keeps the lock keeps every other one out.
			this.owner.release();
			this.startAnew();
		}
	}

	/** Another tab took the lock: close at once, which also stops all storing and sending. */
	private lost() {
		void this.dropClient();
		this.startAnew();
	}

	/** Loads the page again, or says at the sign-in page that a sign-in was cut off. */
	private startAnew() {
		if (this.signingIn) this.leavePage(SIGN_IN_CUT);
		else this.env.reload();
	}

	/** Another tab wrote the encryption state (without the lock, or past it). */
	private storeTaken() {
		this.stale = true;
		void this.voiceEngine?.leave().catch(() => {});
		void this.dropClient().then(() => this.owner.release());
		this.setElsewhere(true);
	}

	private get redirectUri() {
		return `${this.env.origin}/auth/callback`;
	}

	private async keyStore(): Promise<W.WasmKeyStore> {
		this.store ??= await this.mod.WebKeyStore.open();
		return this.store;
	}

	voice(): VoiceEngine | undefined {
		return this.voiceEngine;
	}

	private client(): W.WasmChat {
		if (!this.chat) throw new Error('Not signed in.');
		return this.chat;
	}

	private async start(session: W.WasmSession): Promise<void> {
		const starting = this.startClient(session);
		this.starting = starting;
		try {
			await starting;
		} finally {
			if (this.starting === starting) this.starting = undefined;
		}
	}

	private async startClient(session: W.WasmSession): Promise<void> {
		this.session = session;
		const me = { fid: session.fid, sessionId: session.sessionId };
		const store = await this.keyStore();
		const handle = (event: W.ChatEvent) => {
			// Saved at once: a reload before that would start with the old certificate again. A failed
			// save is made up for by the next renewal or start.
			if (event.type === 'certRenewed') void store.saveCertificate(SESSION, event.cert_pem).catch(() => {});
			if (event.type === 'storeTaken') this.storeTaken();
			// The session may be over: only the server's own answer counts.
			if (event.type === 'signedOut' || event.type === 'sessionEnded') void this.checkEnded(session);
			// The server closed a connection for good: that may be the end of the session.
			if (event.type === 'closed') void this.checkEnded(session);
			if (event.type.startsWith('voice') || event.type.startsWith('call')) this.voiceEngine?.handle(event as VoiceWireEvent);
			if (event.type === 'messageCreated' || event.type === 'messageDecrypted') {
				this.note(event.message);
				void this.flagIncoming(event.message);
			}
			if (event.type === 'messageCreated' || event.type === 'messageDecrypted') this.noteThreadOf(event.message);
			if (event.type === 'threadChanged') this.threadChan.set(event.thread.id, event.thread.channel_id);
			if (event.type === 'keysUpdated' || (event.type === 'deviceApproved' && event.session_id === me.sessionId)) {
				this.keyNews++;
				void this.recheck();
			}
			if (event.type === 'profileUpdated') return this.emit({ type: 'profile.updated', profile: this.keepOwn(event.profile) });
			if (event.type === 'dmCreated' || event.type === 'dmUpdated') return this.dmEvent(event, me);
			for (const e of toEvents(event, me)) {
				if (e.type === 'message.created') this.tagsOf(event);
				this.emit(e);
			}
		};
		this.chat = await this.mod.ChatClient.start(store, session, (event) => {
			const id = conversationOf(event);
			this.inOrder(id, () => (this.session === session ? handle(event) : undefined));
		}, wireStatus(readOwnStatus(session.fid)));
		// Taken from this tab while it started.
		if (!this.owner.owns || this.stale) return void (await this.dropClient());
		this.voiceEngine = new WasmVoiceEngine(this.chat);
		// Signed in with a new-device link: prove its secret, so the device that made it approves us.
		const secret = this.env.storage.getItem(PAIR_KEY);
		if (secret) {
			this.env.storage.removeItem(PAIR_KEY);
			await this.chat.requestApproval(secret).catch(() => {});
		}
	}

	/** What a conversation's later events wait for, by its ID. */
	private checking = new Map<Id, Promise<void>>();

	/** Runs `run` after what came before it in the conversation, at once if nothing is waited
	 * for. Neither another conversation nor a failure holds anything up. */
	private inOrder(id: Id | undefined, run: () => void | Promise<void>): void {
		const before = id ? this.checking.get(id) : undefined;
		const done = before ? before.then(run) : run();
		if (!id || !done) return;
		const next: Promise<void> = done
			.catch(() => {})
			.then(() => {
				if (this.checking.get(id) === next) this.checking.delete(id);
			});
		this.checking.set(id, next);
	}

	/** A DM made or changed, with the personas presented in it. Somebody's persona must be known
	 * before the conversation shows or anything in it is told, else it shows their account. */
	private dmEvent(event: W.ChatEvent & { channel: W.Channel }, me: { fid: string; sessionId: string }): void | Promise<void> {
		const raw = event.channel;
		const say = (dm?: DirectConversation) => {
			for (const e of toEvents(event, me)) this.emit(dm && e.type === 'conversation.created' ? { ...e, conversation: dm } : e);
			if (event.type === 'dmUpdated') {
				this.emit({ type: 'conversation.personas', conversationId: raw.id, personas: dm?.personas ?? {}, ...(dm?.myPersona ? { myPersona: dm.myPersona } : {}), ...(raw.recipients?.length ? { memberIds: raw.recipients } : {}) });
			}
		};
		if (!Object.keys(raw.personas ?? {}).length) return say();
		return this.withPersonas(toDm(raw), raw).then(say, () => say(unchecked(toDm(raw), raw)));
	}

	/** Asks the server whether `session` is over, and again later until that is clear. Its keys go
	 * after it said so twice; else the next start goes on with it. The end is told whenever it is
	 * first heard of, also if the first question got no answer. */
	private async checkEnded(session: W.WasmSession): Promise<W.EndCheck> {
		const store = await this.keyStore();
		const said = await store.checkEnded(SESSION, session.sessionId).catch(() => 'unknown' as const);
		clearTimeout(this.ending);
		if (this.session === session && (said === 'ended' || said === 'unknown')) {
			this.ending = setTimeout(() => void this.checkEnded(session), ASK_AGAIN);
		}
		if (this.chat && this.session === session && this.told !== session && (said === 'ended' || said === 'deleted')) {
			this.told = session;
			// Nothing more is stored for it: a waiting tab may see that it is over.
			this.owner.release();
			this.emit({ type: 'session.ended', message: SESSION_OVER });
		}
		return said;
	}

	/** At a start without a usable session: whether the server ended one, and who did it. */
	private async endedStatus(expired = false): Promise<AuthStatus> {
		const by = await (await this.keyStore()).ended().catch(() => undefined);
		if (by === undefined && !expired) return { authenticated: false };
		return {
			authenticated: false,
			ended: expired ? 'Your sign-in on this device has expired. Sign in again to continue.' : SESSION_OVER,
			...(by ? { signedOut: toSignedOut(by) } : {})
		};
	}

	/** The community view that holds a channel, if it is a community's. */
	private viewOfChannel(channel: Id): W.CommunityView | undefined {
		for (const v of this.views.values()) if (v.channels.some((c) => c.id === channel)) return v;
		return undefined;
	}

	/** The courtesy check before sending: a content rule that blocks refuses the message. */
	private async checkRules(channel: Id, text: string): Promise<void> {
		const view = this.viewOfChannel(channel);
		if (!view || !text) return;
		const rule = await this.guard.blocking(channel, text, view.me?.roles ?? []);
		if (rule) throw new BlockedByRule(blockedMessage(rule));
	}

	/** A moderator's app reports the messages a flagging rule matches (desktop `flag_incoming`). */
	private async flagIncoming(m: W.ChatMessage): Promise<void> {
		const view = this.viewOfChannel(m.channel_id);
		if (!view || m.author === this.session?.fid || !modPerms(view).reports || m.state !== 'ready') return;
		const text = m.body?.text;
		if (!text) return;
		const rule = await this.guard.flagging(m.channel_id, text);
		if (rule) await this.client().reportAutomodMatch(m.channel_id, m.id, rule).catch(() => {});
	}

	private noteThreadOf(m: W.ChatMessage) {
		if (m.thread_id) this.threadChan.set(m.thread_id, m.channel_id);
	}

	/** The channel behind a conversation id: a thread's channel, else the id itself. */
	private chan(conversationId: Id): Id {
		return this.threadChan.get(conversationId) ?? conversationId;
	}

	private thread(t: W.ChatThread): ThreadInfo {
		this.threadChan.set(t.id, t.channel_id);
		return toThread(t);
	}

	private tagsOf(event: W.ChatEvent) {
		if (event.type !== 'messageCreated' && event.type !== 'messageDecrypted') return;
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

	/** How often keys or certificates have come. */
	private keyNews = 0;

	/** Lists the channels with waiting messages again and hands on those now readable. */
	private async recheck(): Promise<void> {
		// One at a time: each reads whole pages.
		if (this.rechecking) return void (this.recheckAgain = true);
		this.rechecking = true;
		try {
			do {
				this.recheckAgain = false;
				await this.recheckOnce();
			} while (this.recheckAgain);
		} finally {
			this.rechecking = false;
		}
	}

	private rechecking = false;
	private recheckAgain = false;

	private async recheckOnce(): Promise<void> {
		const chat = this.chat;
		if (!chat) return;
		for (const [channel, ids] of [...this.waiting]) {
			const page = await chat.listMessages(channel, { limit: 100 }).catch(() => null);
			for (const m of page?.items ?? []) {
				if (ids.has(m.id) && m.state === 'ready') this.emit({ type: 'message.created', message: this.shown(m), late: true });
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
			const store = await this.keyStore();
			let saved = await store.load(SESSION);
			// Only one tab opens the keys of a session; a signed-out one does not wait.
			if (saved) {
				await this.owner.acquire();
				// The other tab may have signed out meanwhile.
				saved = await store.load(SESSION);
			}
			// What a session that is gone left behind.
			await store.sweep().catch(() => {});
			if (!saved) {
				this.owner.release();
				return this.endedStatus();
			}
			try {
				await this.start(saved);
			} catch (e) {
				const expired = e instanceof Error && e.name === 'SessionExpired';
				this.owner.release();
				if (!expired && !(e instanceof Error && e.name === 'SessionRefused')) throw e;
				// By this computer's clock, or by a 401 from whoever: ask the server.
				const said = await this.checkEnded(saved);
				if (expired && said === 'goesOn') {
					throw new Error('the clock of this computer is wrong. Set it right, then load this page again.');
				}
				if (!expired && (said === 'goesOn' || said === 'unknown')) throw e;
				return this.endedStatus(expired);
			}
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
		const returnTo = this.pendingReturn();
		this.env.storage.removeItem(LOGIN_KEY);
		const signedIn = await this.mod.Login.restore(saved).finish(callbackUrl);
		await this.signIn(signedIn);
		// Kept until here: a cancelled or failed sign-in can be tried again.
		this.env.storage.removeItem(RETURN_KEY);
		return returnTo;
	}

	pendingReturn(): string | undefined {
		return this.env.storage.getItem(RETURN_KEY) ?? undefined;
	}

	/** Registers the device, once this tab has the client: a sign-in that gives way must not
	 * leave one on the account. */
	private async signIn(signedIn: { enroll(): Promise<W.WasmSession> }): Promise<void> {
		// A tab that signs in takes over without asking.
		const taken = this.owner.take({ signIn: true });
		// Set before the lock is here: from then on other sign-ins hear of this one.
		const signing = taken.then(async () => this.adoptSession(await signedIn.enroll()));
		this.signingIn = signing;
		try {
			await signing;
		} catch (e) {
			// Out of the lock's queue, unless a client runs here.
			if (!this.chat) this.owner.release();
			throw e;
		} finally {
			this.signingIn = undefined;
		}
	}

	private async adoptSession(session: W.WasmSession): Promise<void> {
		const store = await this.keyStore();
		// Another tab may have signed in while the server was asked: its session stays.
		if (!(await this.owner.stillHeld())) {
			// The device just registered is of no use: end it, so it does not stay on the account.
			await within(CLOSE_LIMIT, session.end().catch(() => {}));
			throw new Error('You signed in in another tab.');
		}
		await store.save(SESSION, session);
		// The keys of a session this one replaces.
		await store.sweep().catch(() => {});
		if (this.chat) await within(CLOSE_LIMIT, this.chat.close());
		await this.start(session);
	}

	/** Loads the page anew at the sign-in page: nothing that was decrypted stays in it. `note` is
	 * said there. */
	leavePage(note: string): void {
		if (note) this.env.storage.setItem(NOTE_KEY, note);
		this.env.navigate(`${this.env.origin}/login`);
	}

	takeNote(): string | null {
		const note = this.env.storage.getItem(NOTE_KEY);
		this.env.storage.removeItem(NOTE_KEY);
		return note;
	}

	async logout(first?: () => Promise<void>): Promise<KeyRemoval | undefined> {
		const signingOut = this.signOut(first);
		this.signingOut = signingOut;
		try {
			return await signingOut;
		} finally {
			this.signingOut = undefined;
			// Waiting tabs go on, and find nobody signed in.
			this.owner.release();
		}
	}

	private async signOut(first?: () => Promise<void>): Promise<KeyRemoval | undefined> {
		clearTimeout(this.ending);
		const { chat, session } = this;
		this.session = undefined;
		// A call first: its microphone and camera go off at once, and the core finds none to wait for.
		const left = this.voiceEngine && within(LEAVE_LIMIT, this.voiceEngine.leave());
		this.env.storage.removeItem(PAIR_KEY);
		this.env.kept.removeItem(CONFIRM_KEY);
		// The keys before anything else: the server may not answer, or the page be closed. Only this
		// session's, if another tab has signed in since. The client goes on from memory.
		const removed = (await this.keyStore()).remove(SESSION, session?.sessionId);
		await removed.catch(() => {});
		await left;
		if (first) await within(PUSH_LIMIT, first());
		// Takes this device's key away and ends the session; offline, it signs out all the same.
		const key = chat && (await within(SIGN_OUT_LIMIT, chat.signOut()));
		if (chat) await within(CLOSE_LIMIT, chat.close());
		this.chat = undefined;
		this.views.clear();
		this.checked.clear();
		await removed;
		return key;
	}

	async signedOutBy(): Promise<SignedOutBy | null> {
		const by = await this.chat?.signedOutBy().catch(() => null);
		return by ? toSignedOut(by) : null;
	}

	/** Runs a sensitive action; if the server wants it confirmed (core §6.6), the user
	 * confirms at the identity provider in a popup, which keeps this page and its client. A
	 * phone may lose the page all the same: the confirmation is then kept for the same
	 * action on the same target (`what`), chosen again (`keepConfirmation`). */
	private async sensitive(what: unknown[], run: (proof?: string) => Promise<void>): Promise<void> {
		try {
			await run();
		} catch (e) {
			const nonce = (e as { nonce?: string }).nonce;
			if (!(e instanceof Error) || e.name !== 'StepUpRequired' || !nonce || !this.session) throw friendly(e);
			const session = this.session.sessionId;
			const action = JSON.stringify(what);
			const kept = this.keptConfirmation();
			this.env.kept.removeItem(CONFIRM_KEY);
			let proof = kept?.session === session && kept.action === action ? kept.proof : undefined;
			if (!proof) {
				const stepUp = await this.mod.StepUp.start(this.session, nonce, this.redirectUri);
				const started: KeptConfirmation = { saved: stepUp.save(), session, action, at: Date.now() };
				this.env.kept.setItem(CONFIRM_KEY, JSON.stringify(started));
				const back = await this.env.confirmInPopup(stepUp.authorizeUrl, (url) => stepUp.matchesState(new URL(url).search.slice(1)));
				this.env.kept.removeItem(CONFIRM_KEY);
				proof = stepUp.finish(back);
			}
			await run(proof).catch((err) => Promise.reject(friendly(err)));
		}
	}

	/** The confirmation that was started last, while the server still takes it. */
	private keptConfirmation(): KeptConfirmation | undefined {
		try {
			const kept = JSON.parse(this.env.kept.getItem(CONFIRM_KEY) ?? 'null') as KeptConfirmation | null;
			return kept && Date.now() - kept.at < (kept.proof ? PROOF_LIMIT : CONFIRM_LIMIT) ? kept : undefined;
		} catch {
			return undefined;
		}
	}

	private startedConfirmation(callbackUrl: string) {
		const kept = this.keptConfirmation();
		const stepUp = kept && this.mod.StepUp.restore(kept.saved);
		return stepUp?.matchesState(new URL(callbackUrl).search.slice(1)) ? { kept, stepUp } : undefined;
	}

	isConfirmation(callbackUrl: string): boolean {
		return new URL(callbackUrl).searchParams.has('id_token') || !!this.startedConfirmation(callbackUrl);
	}

	keepConfirmation(callbackUrl: string): boolean {
		const started = this.startedConfirmation(callbackUrl);
		if (!started) return false;
		const proof = started.stepUp.finish(callbackUrl);
		this.env.kept.setItem(CONFIRM_KEY, JSON.stringify({ ...started.kept, proof, at: Date.now() }));
		return true;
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
		return this.sensitive(['approveDevice', session], (proof) => (proof ? chat.approveDevice(session, proof) : chat.approveDevice(session)));
	}

	rejectSignIn(session: Id): Promise<void> {
		return this.client().refuseDevice(session);
	}

	async backupStatus(): Promise<BackupStatus> {
		return toBackupStatus(await this.client().vaultStatus());
	}

	async oldBackupWrappers(): Promise<BackupWrapper[]> {
		return (await this.client().oldVaultWrappers()).map(toWrapper);
	}

	async replaceBackupKey(): Promise<LostBackup> {
		const chat = this.client();
		let result: LostBackup = 'unchecked';
		await this.sensitive(['replaceBackupKey'], async (proof) => void (result = await (proof ? chat.replaceBackupKey(proof) : chat.replaceBackupKey())));
		return result;
	}

	takesRevocations(): Promise<boolean> {
		return this.client().takesRevocations();
	}

	async remakeBackup(): Promise<string> {
		const chat = this.client();
		let code = '';
		await this.sensitive(['remakeBackup'], async (proof) => void (code = await (proof ? chat.remakeBackup(proof) : chat.remakeBackup())));
		return code;
	}

	/** The passkeys of the key backup belong to this site; they are named by the account. */
	private passkeys(): W.PrfProvider {
		const fid = this.client().fid;
		return this.mod.webAuthnPrfProvider({ userName: fid, userDisplayName: fid });
	}

	async approveWithPasskey(): Promise<void> {
		await this.client().approveWithPasskey(this.passkeys()).catch((e) => Promise.reject(friendlyPasskey(e)));
	}

	async approveWithRecoveryCode(code: string): Promise<void> {
		await this.client().approveWithRecoveryCode(code).catch((e) => Promise.reject(friendly(e)));
	}

	startFresh(): Promise<void> {
		const chat = this.client();
		return this.sensitive(['startFresh'], (proof) => (proof ? chat.startFresh(proof) : chat.startFresh()));
	}

	// --- key backup --------------------------------------------------------

	async backupWrappers(): Promise<BackupWrapper[]> {
		return (await this.client().vaultWrappers()).map(toWrapper);
	}

	async addBackupPasskey(): Promise<BackupWrapper> {
		const chat = this.client();
		const added = await chat.addPasskey(this.passkeys()).catch((e) => Promise.reject(friendly(e)));
		// The library tries again by itself; what was just made must reach the user either way.
		await chat.backUpKeys().catch((e) => console.warn('the keys are not backed up yet', e));
		return toWrapper(added);
	}

	async createRecoveryCode(): Promise<string> {
		const chat = this.client();
		const code = await chat.createRecoveryCode().catch((e) => Promise.reject(friendly(e)));
		// The library tries again by itself; what was just made must reach the user either way.
		await chat.backUpKeys().catch((e) => console.warn('the keys are not backed up yet', e));
		return code;
	}

	removeBackupWrapper(id: Id): Promise<void> {
		return this.client().removeVaultWrapper(id).catch((e) => Promise.reject(friendly(e)));
	}

	deleteBackup(): Promise<void> {
		const chat = this.client();
		return this.sensitive(['deleteBackup'], (proof) => (proof ? chat.deleteVault(proof) : chat.deleteVault()));
	}

	backUpKeys(): Promise<number> {
		return this.client().backUpKeys().catch((e) => Promise.reject(friendly(e)));
	}

	restoreWithPasskey(): Promise<Restored> {
		return this.client()
			.restoreWithPasskey(this.passkeys())
			.catch((e) => Promise.reject(friendlyPasskey(e)));
	}

	restoreWithRecoveryCode(code: string): Promise<Restored> {
		return this.client().restoreWithRecoveryCode(code).catch((e) => Promise.reject(friendly(e)));
	}

	// --- communities -------------------------------------------------------

	async listCommunities(): Promise<Community[]> {
		return (await this.client().listCommunities()).map(toCommunity);
	}

	async unavailableHosts(): Promise<UnavailableHost[]> {
		return (await this.client().unavailableHosts()).map((h) => ({ host: h.host, communityIds: h.community_ids }));
	}

	async createCommunity(name: string): Promise<Community> {
		const view = await this.client().createCommunity(name);
		this.views.set(view.community.id, view);
		return toCommunity(view.community);
	}

	/** Community views being fetched now: a call that needs the view in the same moment (the member
	 * list next to the channel list) takes that one, not the cache's older copy. */
	private fetching = new Map<Id, Promise<W.CommunityView>>();

	private async view(id: Id): Promise<W.CommunityView> {
		const fetching = this.client().getCommunity(id);
		this.fetching.set(id, fetching);
		try {
			const view = await fetching;
			this.views.set(id, view);
			return view;
		} finally {
			if (this.fetching.get(id) === fetching) this.fetching.delete(id);
		}
	}

	async listChannels(communityId: Id): Promise<{ categories: Category[]; channels: Channel[]; voice?: Channel[] }> {
		return toStructure(await this.view(communityId));
	}

	async createChannel(communityId: Id, name: string, categoryId: Id | null, opts: { kind?: string; topic?: string } = {}): Promise<Channel> {
		// The channel's name is lower case with dashes (desktop `create_channel_kind`).
		const clean = name.trim().toLowerCase().replace(/ /g, '-');
		const parent = categoryId ?? (await this.defaultCategory(communityId));
		const made = await this.client().createChannel(communityId, opts.kind ?? 'text', clean, opts.topic?.trim() || null, parent);
		this.views.delete(communityId);
		const shown = toStructure({ community: { id: communityId, name: '' }, channels: [made] });
		const ch = shown.channels[0] ?? shown.voice[0];
		// Its category is not in that structure.
		return ch ? { ...ch, categoryId: made.parent_id ?? null } : { id: made.id, communityId, categoryId: parent, name: clean, position: 0 };
	}

	/** The category new channels go into when none is chosen: the first text channel's. */
	private async defaultCategory(communityId: Id): Promise<string | null> {
		const view = this.views.get(communityId) ?? (await this.view(communityId));
		return view.channels.find((c) => c.type === 'text' || c.type === 'announcement')?.parent_id ?? null;
	}

	async creationCheck(host: string | null): Promise<CreationCheck> {
		const chat = this.client();
		const home = chat.fid.split('@')[1] ?? '';
		const other = host?.trim();
		if (other && other.toLowerCase() !== home.toLowerCase()) {
			try {
				const info = await chat.serverInfoOn(other);
				const note = creationRefusal(info.community_creation, home);
				return { allowed: note === null, note: note ?? '', host: other };
			} catch (e) {
				return { allowed: false, note: `Could not reach ${other}: ${e instanceof Error ? e.message : String(e)}`, host: other };
			}
		}
		const info = await chat.serverInfoOn(home);
		if (info.community_creation.local !== 'admins') return { allowed: true, note: '', host: home };
		const admin = (await this.accountInfo().catch(() => null))?.isAdmin ?? false;
		return admin
			? { allowed: true, note: '', host: home }
			: { allowed: false, note: 'Only administrators of this server can create communities here.', host: home };
	}

	async createCommunityOn(name: string, host: string | null): Promise<Community> {
		const chat = this.client();
		const other = host?.trim();
		const home = chat.fid.split('@')[1] ?? '';
		if (!other || other.toLowerCase() === home.toLowerCase()) return this.createCommunity(name.trim());
		const view = await chat.createCommunityOn(other, name.trim());
		this.views.set(view.community.id, view);
		return toCommunity(view.community);
	}

	async updateCommunity(communityId: Id, name: string, description: string): Promise<void> {
		await this.client().updateCommunity(communityId, name.trim(), description.trim());
		this.views.delete(communityId);
	}

	async setCommunityIcon(communityId: Id, file: File): Promise<void> {
		await this.client().setCommunityIcon(communityId, await this.upload(file));
		this.views.delete(communityId);
		this.forgetPictures(communityId);
	}

	async setCommunityBanner(communityId: Id, file: File): Promise<void> {
		await this.client().setCommunityBanner(communityId, await this.upload(file));
		this.views.delete(communityId);
		this.forgetPictures(communityId);
	}

	deleteCommunity(communityId: Id): Promise<void> {
		this.views.delete(communityId);
		return this.client().deleteCommunity(communityId);
	}

	async createCategory(communityId: Id, name: string): Promise<Category> {
		const made = await this.client().createChannel(communityId, 'category', name.trim(), null, null);
		this.views.delete(communityId);
		return { id: made.id, communityId, name: made.name ?? name.trim(), position: made.position ?? 0 };
	}

	async renameChannel(id: Id, name: string): Promise<void> {
		await this.client().updateChannel(id, { name: name.trim() });
	}

	deleteChannel(id: Id): Promise<void> {
		return this.client().deleteChannel(id);
	}

	async setChannelLayout(communityId: Id, placements: Placement[]): Promise<void> {
		await this.client().repositionChannels(communityId, placements);
		this.views.delete(communityId);
	}

	async setVoiceOrder(communityId: Id, ids: Id[]): Promise<void> {
		// The parent as the host has it: left out of a placement, it would be taken away.
		const view = await this.view(communityId);
		const parent = (id: Id) => view.channels.find((c) => c.id === id)?.parent_id ?? null;
		await this.setChannelLayout(communityId, ids.map((id, position) => ({ id, position, parent: parent(id) })));
	}

	async channelPerms(communityId: Id, id: Id): Promise<ChannelPerms> {
		const view = await this.view(communityId);
		const ch = view.channels.find((c) => c.id === id);
		if (!ch) throw new Error('The channel is gone.');
		const parent = view.channels.find((c) => c.id === ch.parent_id && c.type === 'category');
		return {
			overwrites: overwritesOf(ch.overwrites),
			inherit: ch.inherit_overwrites ?? false,
			hasParent: !!parent,
			parentName: parent?.name ?? '',
			parent: parent ? overwritesOf(parent.overwrites) : []
		};
	}

	async setChannelPerms(id: Id, patch: { overwrites?: Overwrite[]; inherit?: boolean }): Promise<void> {
		const body: Record<string, unknown> = {};
		if (patch.overwrites) body.overwrites = overwritesWire(patch.overwrites);
		if (patch.inherit !== undefined) body.inherit_overwrites = patch.inherit;
		await this.client().updateChannel(id, body);
	}

	async roles(communityId: Id): Promise<RoleSet> {
		const view = await this.view(communityId);
		if (!view.me) throw new Error('You are not a member of this community.');
		return roleSet(communityId, view.community.owner ?? '', view.me, await this.client().listRoles(communityId));
	}

	async createRole(communityId: Id, name: string): Promise<Id> {
		return (await this.client().createRole(communityId, name)).id;
	}

	async saveRole(communityId: Id, role: Id, patch: RolePatch): Promise<void> {
		const body: Record<string, unknown> = {
			permissions: patch.permissions.toString(),
			color: patch.color ? colorBits(patch.color) : null,
			hoist: patch.hoist,
			mentionable: patch.mentionable
		};
		// The host refuses any name for @everyone.
		if (role !== communityId) body.name = patch.name;
		await this.client().updateRole(role, body);
		this.views.delete(communityId);
	}

	async deleteRole(communityId: Id, role: Id): Promise<void> {
		await this.client().deleteRole(role);
		this.views.delete(communityId);
	}

	async moveRoles(communityId: Id, positions: [Id, number][]): Promise<void> {
		await this.client().repositionRoles(communityId, positions);
		this.views.delete(communityId);
	}

	async setMemberRoles(communityId: Id, user: Id, roles: Id[]): Promise<void> {
		await this.client().setMemberRoles(communityId, user, roles);
	}

	async reportMessage(channelId: Id, messageId: Id, reason: string, comment: string): Promise<void> {
		await this.client().reportMessage(channelId, messageId, reason, comment || null);
	}

	async auditLog(communityId: Id, before?: string): Promise<AuditPage> {
		const page = await this.client().auditLog(communityId, before ?? null);
		const out: AuditPage = { items: page.items.map(auditItem) };
		if (typeof page.next === 'string') out.next = page.next;
		return out;
	}

	async listReports(communityId: Id): Promise<ReportItem[]> {
		return (await this.client().listReports(communityId)).map(reportItem).sort((a, b) => b.createdAt - a.createdAt);
	}

	async actOnReport(r: ReportItem, action: ReportAction): Promise<void> {
		const chat = this.client();
		let resolved = true;
		let note: string;
		if (action === 'dismiss') {
			resolved = false;
			note = 'Dismissed';
		} else if (action === 'resolve') {
			note = 'Dealt with';
		} else if (action === 'deleteMessage') {
			if (!r.message) throw new Error('The report does not name a message.');
			await chat.deleteMessage(r.channel, r.message);
			note = 'Message deleted';
		} else {
			if (!r.author) throw new Error('The report does not say who wrote the message.');
			await this.moderateMember(r.community, r.author, action, 'Reported message');
			note = action === 'kick' ? 'Author kicked' : action === 'ban' ? 'Author banned' : 'Author timed out';
		}
		await chat.resolveReport(r.id, resolved, note);
	}

	async moderateMember(communityId: Id, user: Id, action: MemberAction, reason?: string): Promise<void> {
		const chat = this.client();
		if (action === 'kick') await chat.kickMember(communityId, user);
		else if (action === 'ban') await chat.banMember(communityId, user, reason ?? null);
		else await chat.timeoutMember(communityId, user, Date.now() + action.timeout * 1000, reason ?? null);
	}

	async setSlowmode(channelId: Id, seconds: number): Promise<void> {
		await this.client().setSlowmode(channelId, seconds);
	}

	/** The rules of the community's first text channel (they are set on all of them together). */
	async contentRules(communityId: Id): Promise<RuleSpec[]> {
		const view = this.views.get(communityId) ?? (await this.view(communityId));
		const ch = view.channels.find((c) => c.type === 'text');
		if (!ch) return [];
		return ((await this.client().contentRules(ch.id))?.rules ?? []).map(toRuleSpec);
	}

	async setContentRules(communityId: Id, rules: RuleSpec[]): Promise<void> {
		const view = this.views.get(communityId) ?? (await this.view(communityId));
		const channels = view.channels.filter((c) => c.type === 'text' || c.type === 'announcement').map((c) => c.id);
		await this.client().setContentRules(channels, { version: 1, rules: rules.map(fromRuleSpec) });
		this.guard.forget();
	}

	async listWebhooks(communityId: Id): Promise<WebhookInfo[]> {
		return (await this.client().listWebhooks(communityId)).map(toWebhook);
	}

	async createWebhook(communityId: Id, channelId: Id, name: string, avatarUrl?: string): Promise<{ webhook: WebhookInfo; url: string }> {
		const made = await this.client().createWebhook(communityId, channelId, name, avatarUrl ?? null);
		return { webhook: toWebhook(made), url: made.url };
	}

	async renameWebhook(communityId: Id, id: Id, name: string): Promise<WebhookInfo> {
		return toWebhook(await this.client().renameWebhook(communityId, id, name));
	}

	deleteWebhook(communityId: Id, id: Id): Promise<void> {
		return this.client().deleteWebhook(communityId, id);
	}

	async listMembers(communityId: Id): Promise<MemberList> {
		const chat = this.client();
		const view = await (this.fetching.get(communityId) ?? this.views.get(communityId) ?? this.view(communityId));
		// Not the server's list alone: also whoever can read the encrypted chats without being in it.
		const members = await chat.allMembers(communityId);
		const marks = await this.verified(members.map((m) => [m.fid, m.persona] as const), `chat:${communityId}`);
		const list = toMembers(members, view.roles ?? []);
		for (const m of list.members) if (marks[m.userId]) m.persona = marks[m.userId];
		const certs = Object.fromEntries(members.map((m) => [m.fid, m.persona]));
		const mine = ownPid(marks, certs, chat.fid);
		return { ...list, ...(mine ? { myPersona: mine } : {}), mentionEveryone: mayMentionEveryone(view), manageExpressions: mayManageExpressions(view), perms: modPerms(view) };
	}

	async channelReaders(channelId: Id): Promise<Id[] | null> {
		return (await this.client().channelReaders(channelId)) ?? null;
	}

	parseMarkdown(text: string): MdBlock[] {
		return parseDoc(this.mod.parseMarkdown(text), text);
	}

	plainText(text: string, names: Record<Id, string>): string {
		return this.mod.markdownPlainText(text, names);
	}

	async listExpressions(communityId: Id): Promise<Expressions> {
		const chat = this.client();
		const [emoji, stickers] = await Promise.all([chat.listEmoji(communityId), chat.listStickers(communityId)]);
		return { emoji: emoji.map(toEmoji), stickers: stickers.map(toSticker) };
	}

	async usableEmoji(conversationId: Id): Promise<EmojiGroup[]> {
		return (await this.client().usableEmoji(this.chan(conversationId))).map(toEmojiGroup);
	}

	async createEmoji(communityId: Id, name: string, file: File): Promise<CustomEmoji> {
		return toEmoji(await this.client().createEmoji(communityId, name, file.type, new Uint8Array(await file.arrayBuffer())));
	}

	async renameEmoji(communityId: Id, id: Id, name: string): Promise<void> {
		await this.client().renameEmoji(communityId, id, name);
	}

	deleteEmoji(communityId: Id, id: Id): Promise<void> {
		return this.client().deleteEmoji(communityId, id);
	}

	async createSticker(communityId: Id, name: string, description: string, file: File): Promise<Sticker> {
		const bytes = new Uint8Array(await file.arrayBuffer());
		return toSticker(await this.client().createSticker(communityId, name, description || null, file.type, bytes));
	}

	async updateSticker(communityId: Id, id: Id, name: string, description: string): Promise<void> {
		await this.client().updateSticker(communityId, id, name, description);
	}

	deleteSticker(communityId: Id, id: Id): Promise<void> {
		return this.client().deleteSticker(communityId, id);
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

	/** The server a link to `communityId` names: this one's own origin, or `https://<host>` for a
	 * community another server hosts (desktop `invite_link`). */
	inviteLink(communityId: Id, code: string): string {
		const home = this.client().fid.split('@')[1] ?? '';
		const host = this.views.get(communityId)?.community.host;
		const base = host && host.toLowerCase() !== home.toLowerCase() ? `https://${host}` : this.env.origin;
		return `${base}/invite/${encodeURIComponent(code)}`;
	}

	/** The public preview of an invite on this server (harmony-chat §5.7), or on `host`. */
	async getInvite(code: string, host?: string | null): Promise<InvitePreview | null> {
		type Preview = {
			kind?: string;
			community?: { id?: string; name?: string; icon?: string | null; description?: string | null; member_count?: number };
			inviter?: { fid?: string; display_name?: string };
			signup_available?: boolean;
		};
		let p: Preview;
		const foreign = host && !this.isHome(host) ? host : undefined;
		// Only the server's "no such invite" (404, 410) says that it does not work.
		const gone = (status?: number) => status === 404 || status === 410;
		if (foreign) {
			try {
				// Anonymous in core: no FSAT, no connection to that server until Accept.
				p = (await this.client().previewInviteOn(foreign, code)) as Preview;
			} catch (e) {
				if (gone((e as { status?: number }).status)) return null;
				throw e;
			}
		} else {
			const res = await this.env.fetch(`${this.env.origin}/.p2/harmony-chat/v0/invites/${encodeURIComponent(code)}`);
			if (gone(res.status)) return null;
			if (!res.ok) throw new Error(`invite: ${res.status}`);
			p = (await res.json()) as Preview;
		}
		return {
			code,
			kind: p.kind === 'dm' ? 'dm' : 'community',
			communityName: p.community?.name ?? '',
			...(p.community?.icon ? { icon: p.community.icon } : {}),
			memberCount: p.community?.member_count ?? 0,
			...(p.community?.id ? { communityId: p.community.id } : {}),
			...(p.community?.description ? { description: p.community.description } : {}),
			inviterName: p.inviter?.display_name || (p.inviter?.fid ? userOf(p.inviter.fid).displayName : 'Someone'),
			...(foreign ? { host: foreign } : {}),
			...(p.signup_available ? { signup: true } : {})
		};
	}

	async acceptDmInvite(code: string, host?: string | null): Promise<DirectConversation> {
		const raw = await this.client().acceptDmInvite(host || (this.client().fid.split('@').pop() ?? ''), code);
		return this.withPersonas(toDm(raw), raw);
	}

	private isHome(host: string): boolean {
		return host.toLowerCase() === (this.client().fid.split('@')[1] ?? '').toLowerCase();
	}

	async acceptInvite(code: string, host?: string | null): Promise<Community> {
		const other = host && !this.isHome(host) ? host : null;
		const chat = this.client();
		const joined = (await (other ? chat.acceptInviteOn(other, code) : chat.acceptInvite(code))) as { community: W.Community };
		if (other) await this.view(joined.community.id).catch(() => undefined);
		return toCommunity(joined.community);
	}

	// --- direct conversations ----------------------------------------------

	async listDirectConversations(): Promise<{ conversations: DirectConversation[]; users: User[] }> {
		// A request the user has not accepted is listed under the message requests.
		const raw = (await this.client().listDms()).filter((c) => !c.request);
		const conversations = await Promise.all(raw.map(async (c) => this.withPersonas(toDm(c), c)));
		const people = new Set(conversations.flatMap((c) => c.memberIds));
		return { conversations, users: [...people].map((f) => userOf(f)) };
	}

	async lookupAccount(userId: Id): Promise<Lookup> {
		// A server answers for any name, so only its "not found" says that there is no account;
		// otherwise the search for the person's server decides.
		try {
			await this.client().getProfile(userId);
			return 'found';
		} catch (e) {
			return (e as { status?: number }).status === 404 ? 'missing' : 'unreachable';
		}
	}

	async openDirectConversation(userIds: Id[], name?: string): Promise<DirectConversation> {
		const me = this.client().fid;
		const others = userIds.filter((u) => u !== me);
		if (others.length === 1) {
			// Someone new: nothing is created until the first message (a request).
			const found = await this.client().findDm(others[0]);
			if (!found) return draftOf(me, others[0], Date.now());
			// Their request is gone from the list (they were blocked, say): it opens to be written in,
			// and the first message accepts it.
			if (found.request && !(await this.client().listDmRequests()).some((r) => r.channel_id === found.id)) {
				return draftOf(me, others[0], Date.now());
			}
			return { ...(await this.withPersonas(toDm(found), found)), ...(found.request ? { request: true } : {}) };
		}
		return this.startGroup(others, name, null);
	}

	/** The persona goes with the group from the start: its requests show it. */
	private async startGroup(others: Id[], name: string | undefined, persona: string | null): Promise<DirectConversation> {
		const { channel, not_asked } = await this.client().createGroup(others, name?.trim() || undefined, persona ?? undefined);
		const dm = await this.withPersonas(toDm(channel), channel);
		return { ...dm, ...(persona ? { myPersona: persona } : {}), ...(not_asked.length ? { notAsked: not_asked } : {}) };
	}

	async sendFirstMessage(to: Id, content: string, persona: string | null = null): Promise<DirectConversation> {
		if (!persona) {
			const plain = await this.client().startDm(to, content);
			return this.withPersonas(toDm(plain), plain);
		}
		// The persona goes into the request itself (desktop `send_first_message`).
		const raw = await this.client().startDmAs(to, content, persona).catch((e) => Promise.reject(friendly(e)));
		const dm = await this.withPersonas(toDm(raw), raw);
		// A DM that existed already comes back as it was: present the persona there.
		if (dm.myPersona !== persona) await this.setDmPersona(dm.id, persona);
		return { ...dm, myPersona: persona };
	}

	async askAgain(conversationId: Id, userId: Id): Promise<void> {
		await this.client().addDmRecipient(conversationId, userId);
	}

	async listDmRequests(): Promise<DmRequest[]> {
		return (await this.client().listDmRequests()).map(toDmRequest);
	}

	async acceptDmRequest(id: Id): Promise<DirectConversation> {
		const raw = await this.client().acceptDmRequest(id);
		return this.withPersonas(toDm(raw), raw);
	}

	ignoreDmRequest(id: Id, ignored: boolean): Promise<void> {
		return this.client().ignoreDmRequest(id, ignored);
	}

	leaveCommunity(communityId: Id): Promise<void> {
		return this.client().leaveCommunity(communityId);
	}

	listBlocks(): Promise<Id[]> {
		return this.client().listBlocks();
	}

	block(userId: Id): Promise<void> {
		return this.client().block(userId);
	}

	unblock(userId: Id): Promise<void> {
		return this.client().unblock(userId);
	}

	otherApprovedDevices(): Promise<number> {
		return this.client().approvedElsewhere();
	}

	blockDmRequest(id: Id, report: boolean): Promise<void> {
		return this.client().blockDmRequest(id, report);
	}

	async dmPrivacy(): Promise<DmPrivacy> {
		return toPrivacy(await this.client().dmSettings());
	}

	async setDmFrom(value: string): Promise<DmPrivacy> {
		return toPrivacy(await this.client().setDmFrom(value));
	}

	async setCommunityDms(communityId: Id, allow: boolean | null): Promise<DmPrivacy> {
		return toPrivacy(await this.client().setCommunityDms(communityId, allow));
	}

	async createDmInvite(): Promise<DmInvite> {
		return toDmInvite(await this.client().createDmInvite(), this.env.origin);
	}

	async listDmInvites(): Promise<DmInvite[]> {
		return (await this.client().listDmInvites()).map((i) => toDmInvite(i, this.env.origin));
	}

	revokeDmInvite(code: string): Promise<void> {
		return this.client().revokeInvite(code);
	}

	// --- read receipts, notification settings, rail and pinned channels -----

	async loadReadReceipts(channelId: Id): Promise<ReadReceipt[]> {
		const parent = this.chan(channelId);
		if (parent !== channelId) {
			const list = await this.client().threadReadPositions(parent, channelId);
			return list.map((p) => ({ user: p.fid, upTo: p.last_read_id, at: Date.now() }));
		}
		const list = await this.client().readPositions(channelId, 200);
		return list.map((p) => ({ user: p.fid, upTo: p.last_read_id, at: p.read_at }));
	}

	async receiptSettings(): Promise<ReceiptSettings> {
		return toReceiptSettings(await this.client().readReceiptPrefs());
	}

	async setReceipts(send: boolean): Promise<void> {
		await this.client().setReadReceipts(send);
	}

	async setDmReceipts(channelId: Id, send: boolean | null): Promise<void> {
		await this.client().setDmReadReceipts(channelId, send);
	}

	async loadNotificationSettings(): Promise<NotifSettings> {
		return toNotifSettings(await this.client().notificationSettings());
	}

	async setNotifications(scope: 'community' | 'channel', id: Id, update: W.NotificationUpdate) {
		const set = scope === 'community' ? await this.client().setCommunityNotifications(id, update) : await this.client().setChannelNotifications(id, update);
		return toSetting(set);
	}

	async pushVapidKey(anchor?: string): Promise<Uint8Array> {
		return this.client().vapidKey(anchor);
	}

	async pushRegister(sub: { endpoint: string; p256dh: string; auth: string }, anchor?: string): Promise<{ id: string }> {
		const reg = await this.client().registerPushSubscription(sub.endpoint, sub.p256dh, sub.auth, anchor);
		return { id: reg.id };
	}

	async pushTargets(): Promise<PushTarget[]> {
		const home = this.client().fid.split('@').pop() ?? '';
		const [spaces, settings] = await Promise.all([this.client().listSpaces(), this.loadNotificationSettings()]);
		return pushTargets(home, spaces, settings, Date.now());
	}

	async pushList(): Promise<{ id: string; endpoint: string }[]> {
		return (await this.client().pushSubscriptions()).map((s) => ({ id: s.id, endpoint: s.endpoint }));
	}

	async pushRemove(id: string): Promise<void> {
		await this.client().deletePushSubscription(id);
	}

	async loadRail(): Promise<RailEntry[]> {
		return layout(await this.client().listSpaces());
	}

	/** Stores the arrangement in the space list: folders first, then communities, then the folders
	 * that are gone (deleting a folder keeps its communities). Desktop \`save_rail\`. */
	async saveRail(entries: RailEntry[]): Promise<void> {
		const home = this.client().fid.split('@').pop() ?? '';
		const current = await this.client().listSpaces();
		// A community whose server does not answer has no view: its entry names the server.
		const hostOf = (c: Id) => this.views.get(c)?.community.host || current.find((s) => s.kind === 'community' && s.id === c)?.host || home;
		const wanted = spaces(entries, hostOf);
		keepPins(wanted, current);
		await this.applySpaces(wanted, current);
	}

	private async applySpaces(wanted: W.Space[], current: W.Space[]) {
		const key = (s: W.Space) => JSON.stringify([s.key, s.host, s.kind, s.id, s.position, s.name ?? null, s.color ?? null, s.folder ?? null, s.pinned ?? []]);
		const same = (a: W.Space, b: W.Space) => key(a) === key(b);
		const changed = (s: W.Space) => !current.some((c) => same(c, s));
		for (const kind of ['folder', 'community'] as const) {
			for (const space of wanted.filter((s) => s.kind === kind && changed(s))) await this.client().putSpace(space);
		}
		for (const gone of current.filter((s) => s.kind === 'folder' && !wanted.some((w) => w.key === s.key))) await this.client().deleteSpace(gone.key);
	}

	async loadPinnedChannels(): Promise<Record<Id, Id[]>> {
		return pins(await this.client().listSpaces());
	}

	/** Stores the pinned channels of a community on its space in the list. */
	async savePinnedChannels(communityId: Id, channels: Id[]): Promise<void> {
		const current = await this.client().listSpaces();
		const home = this.client().fid.split('@').pop() ?? '';
		const host = this.views.get(communityId)?.community.host || home;
		const found = current.find((s) => s.kind === 'community' && s.id === communityId);
		const space: W.Space = { ...(found ?? { key: `${host}/${communityId}`, host, kind: 'community', id: communityId, position: 0 }), pinned: channels };
		await this.client().putSpace(space);
	}

	// --- messages ----------------------------------------------------------

	async getMessages(conversationId: Id, opts: { before?: Id; around?: Id; limit: number }): Promise<MessagePage> {
		const query: W.MessageQuery = {};
		const channel = this.chan(conversationId);
		if (channel !== conversationId) query.thread_id = conversationId;
		if (opts.before) query.before = opts.before;
		if (opts.around) query.around = opts.around;
		query.limit = opts.limit;
		const news = this.keyNews;
		const page = await this.client().listMessages(channel, query);
		const messages = page.items.map((m) => this.shown(m));
		// The news of keys that came meanwhile was not for these messages: nobody had them yet.
		if (this.keyNews !== news && page.items.some((m) => m.state === 'pending')) void this.recheck();
		return {
			messages,
			hasMore: page.has_more_before,
			hasMoreAfter: page.has_more_after
		};
	}

	/** A message for the UI, remembering what the backend needs of it later. */
	private shown(m: W.ChatMessage): Message {
		this.noteThreadOf(m);
		return toMessage(this.note(m), this.client().fid);
	}

	async sendMessage(conversationId: Id, message: NewMessage): Promise<Message> {
		const channel = this.chan(conversationId);
		// A send that hangs says where, for the next report of one.
		let waitingFor = 'the content rules';
		const slow = setTimeout(() => console.warn(`A message has waited 10 seconds for ${waitingFor}.`), 10_000);
		try {
			await this.checkRules(channel, message.content);
			waitingFor = 'the client to encrypt and post it';
			const posted = this.post(conversationId, channel, message);
			this.expect(posted, 'send');
			return await posted;
		} finally {
			clearTimeout(slow);
		}
	}

	private async post(conversationId: Id, channel: Id, message: NewMessage): Promise<Message> {
		const draft: Parameters<W.WasmChat['sendMessage']>[1] = { text: message.content };
		if (message.replyTo) draft.reply_to = message.replyTo;
		if (message.mentions) draft.mentions = message.mentions;
		if (message.attachments?.length) draft.attachments = message.attachments.map((a) => a.ref as W.AttachmentRef);
		if (message.sticker) draft.sticker = message.sticker;
		// The same for every try, so that a lost answer does not post it twice (§2.9.1).
		draft.client_ref = message.nonce;
		if (channel !== conversationId) return this.shown(await this.client().sendThreadMessage(channel, conversationId, draft));
		return this.shown(await this.client().sendMessage(conversationId, draft).catch((e) => Promise.reject(friendly(e))));
	}

	editMessage(conversationId: Id, messageId: Id, content: string): Promise<Id[]> {
		return this.client()
			.editMessage(this.chan(conversationId), messageId, content)
			.then((dropped) => dropped ?? [])
			.catch((e) => Promise.reject(friendly(e)));
	}

	deleteMessage(conversationId: Id, messageId: Id): Promise<void> {
		return this.client().deleteMessage(this.chan(conversationId), messageId);
	}

	async setReaction(conversationId: Id, messageId: Id, emoji: string, on: boolean, tag?: string): Promise<Id[]> {
		const chat = this.client();
		const channel = this.chan(conversationId);
		const run = async (): Promise<Id[]> => {
			if (tag) await (on ? chat.joinReaction(channel, messageId, tag) : chat.leaveReaction(channel, messageId, tag));
			else if (on) return (await chat.addReaction(channel, messageId, emoji)) ?? [];
			else await chat.removeReaction(channel, messageId, emoji);
			return [];
		};
		return run().catch((e) => Promise.reject(friendly(e)));
	}

	async reactionUsers(conversationId: Id, messageId: Id, tag: string): Promise<Id[]> {
		return this.client().listReactors(this.chan(conversationId), messageId, tag);
	}

	fileLimit(conversationId: Id): FileLimit {
		return this.client().fileLimit(this.chan(conversationId));
	}

	async uploadAttachment(conversationId: Id, file: File): Promise<Attachment> {
		const mime = file.type || 'application/octet-stream';
		const data = new Uint8Array(await file.arrayBuffer());
		const a = await this.client()
			.uploadAttachment(this.chan(conversationId), file.name, mime, data)
			.catch((e) => {
				// Not by the status alone: a full storage answers 413 too.
				const tooLarge = e instanceof Error && e.message.startsWith('PayloadTooLarge');
				throw tooLarge ? new Error(REFUSED_AS_TOO_LARGE) : e;
			});
		return { id: a.id, name: a.name, size: a.size, mime: a.mime, ref: a };
	}

	async downloadAttachment(conversationId: Id, attachment: Attachment): Promise<Blob> {
		if (!attachment.ref) throw new Error('The file is not sent yet.');
		const bytes = await this.client().downloadAttachment(this.chan(conversationId), attachment.ref as W.AttachmentRef);
		return new Blob([bytes as BlobPart], { type: attachment.mime });
	}

	// --- threads, forums and announcements ---------------------------------

	async threads(channelId: Id, before?: number): Promise<ThreadInfo[]> {
		return (await this.client().listThreads(channelId, before ?? null)).map((t) => this.thread(t));
	}

	async startThread(channelId: Id, messageId: Id, name: string): Promise<ThreadInfo> {
		return this.thread(await this.client().startThread(channelId, messageId, name));
	}

	async createForumPost(channelId: Id, title: string, message: NewMessage): Promise<ThreadInfo> {
		await this.checkRules(channelId, message.content);
		const draft: Parameters<W.WasmChat['createForumPost']>[2] = { text: message.content, client_ref: message.nonce };
		if (message.mentions) draft.mentions = message.mentions;
		if (message.attachments?.length) draft.attachments = message.attachments.map((a) => a.ref as W.AttachmentRef);
		return this.thread(await this.client().createForumPost(channelId, title, draft));
	}

	async updateThread(channelId: Id, threadId: Id, edit: ThreadEdit): Promise<ThreadInfo> {
		return this.thread(await this.client().updateThread(channelId, threadId, edit));
	}

	deleteThread(channelId: Id, threadId: Id): Promise<void> {
		return this.client().deleteThread(channelId, threadId);
	}

	async held(conversationId: Id): Promise<Held | null> {
		const held = await this.client().held(this.chan(conversationId));
		return held && { userId: held.fid, mine: held.fid === this.client().fid, reason: held.reason };
	}

	async requestTexts(conversationId: Id): Promise<RequestText[]> {
		return (await this.client().requestTexts(conversationId)).map((t) => ({ requestId: t.request_id, from: t.from, text: t.text, sentAt: t.sent_at }));
	}

	participantChanges(conversationId: Id): Promise<ParticipantChange[]> {
		return this.client().participantChanges(conversationId);
	}

	async listPins(conversationId: Id): Promise<Pin[]> {
		return (await this.client().listPins(conversationId)).map((p) => toPin(p, this.client().fid));
	}

	async setPinned(conversationId: Id, messageId: Id, pinned: boolean): Promise<void> {
		const chat = this.client();
		await (pinned ? chat.pinMessage(conversationId, messageId) : chat.unpinMessage(conversationId, messageId));
	}

	/** The profile of `fid`, kept for a few minutes; `null` when it cannot be asked. */
	private profile(fid: string): Promise<W.Profile | null> {
		const kept = this.profiles.get(fid);
		if (kept && Date.now() - kept.at < PROFILE_TTL_MS) return kept.asked;
		const asked = this.client()
			.getProfile(fid)
			.catch((): null => {
				this.profiles.delete(fid);
				return null;
			});
		this.profiles.set(fid, { at: Date.now(), asked });
		return asked;
	}

	async displayNameOf(user: Id): Promise<string | null> {
		const p = await this.profile(user);
		// Of an invalid profile only the address shows, also where a list had a name from its server.
		if (p?.state === 'invalid') return userOf(user).displayName;
		return p?.display_name?.trim() || null;
	}

	async loadPicture(ref: PictureRef): Promise<Blob | null> {
		// A public image, asked for as the preview is: without a session, signed in or not.
		if ('inviteIcon' in ref) {
			const server = ref.host ? `https://${ref.host}` : this.env.origin;
			const res = await this.env.fetch(`${server}/.p2/harmony-chat/v0/images/${encodeURIComponent(ref.inviteIcon)}`, { credentials: 'omit' });
			return res.ok ? res.blob() : null;
		}
		const chat = this.client();
		// The library keeps what it opened; the channel is the one a thread is in.
		if ('emoji' in ref) {
			const image = await chat.emojiImage(this.chan(ref.conversation), ref.emoji, ref.pictures);
			return image ? new Blob([image.bytes as BlobPart], { type: image.mime }) : null;
		}
		const key = JSON.stringify(ref);
		let loading = this.pictures.get(key);
		if (!loading) {
			loading = (async () => {
				if ('user' in ref) {
					// A persona's own picture is named: its owner's profile is not asked.
					if (ref.image) return chat.downloadActorImage(ref.user, ref.image);
					const profile = await this.profile(ref.user);
					if (!profile) throw new Error('profile unavailable');
					const id = ref.image ?? (ref.kind === 'banner' ? profile.banner : profile.avatar);
					return id ? chat.downloadActorImage(ref.user, id) : null;
				}
				if ('expression' in ref) return chat.downloadImage(ref.community, ref.expression);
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

	// --- personas, bots, the administration, moving the account -------------

	/** The persona verified last by scope and FID, shown on while another check cannot be made. */
	private checked = new Map<string, PersonaMark>();

	/** The personas a place's certificates present. Only one that is over shows the account
	 * (spec §2.11.4); any other that cannot be verified is marked `unchecked`. */
	private async verified(certs: (readonly [Id, unknown])[], scope: string): Promise<Record<Id, PersonaMark>> {
		const chat = this.client();
		const out: Record<Id, PersonaMark> = {};
		await Promise.all(
			certs
				.filter(([, cert]) => cert)
				.map(async ([fid, cert]) => {
					const key = `${scope} ${fid}`;
					const shown = await chat.verifyPersona(cert, scope).catch(() => ({ unchecked: true as const, unknown: true }));
					if (!shown) return void this.checked.delete(key);
					if ('unchecked' in shown) {
						const before = shown.unknown ? this.checked.get(key) : undefined;
						if (!before) this.checked.delete(key);
						out[fid] = before ?? { pid: '', unchecked: true };
						return;
					}
					const mark = { pid: shown.pid, ...(shown.display_name ? { displayName: shown.display_name } : {}), ...(shown.bio ? { bio: shown.bio } : {}), ...(shown.avatar ? { avatar: shown.avatar } : {}), ...(shown.banner ? { banner: shown.banner } : {}) };
					this.checked.set(key, mark);
					out[fid] = mark;
				})
		);
		return out;
	}

	private async withPersonas(dm: DirectConversation, raw: W.Channel): Promise<DirectConversation> {
		const marks = await this.verified(Object.entries(raw.personas ?? {}), `dm:${raw.id}`);
		if (!Object.keys(marks).length) return dm;
		const mine = ownPid(marks, raw.personas, this.client().fid);
		return { ...dm, personas: marks, ...(mine ? { myPersona: mine } : {}) };
	}

	async personas(): Promise<PersonaInfo[]> {
		return (await this.client().personas().catch((e) => Promise.reject(friendly(e)))).map(toPersona);
	}

	createPersona(pid: string, displayName: string): Promise<string> {
		return this.client().createPersona(pid.trim(), displayName.trim()).catch((e) => Promise.reject(friendly(e)));
	}

	renewPersonas(): Promise<void> {
		return this.client().renewPersonas().catch((e) => Promise.reject(friendly(e)));
	}

	deletePersona(pid: string): Promise<void> {
		return this.client().deletePersona(pid).catch((e) => Promise.reject(friendly(e)));
	}

	editPersona(pid: string, displayName: string, bio: string): Promise<void> {
		return this.client().editPersona(pid, displayName, bio).catch((e) => Promise.reject(friendly(e)));
	}

	async setPersonaPicture(pid: string, banner: boolean, file: File): Promise<void> {
		await this.client().setPersonaPicture(pid, banner, await this.upload(file)).catch((e) => Promise.reject(friendly(e)));
	}

	setCommunityPersona(communityId: Id, pid: string | null): Promise<void> {
		return this.client().setCommunityPersona(communityId, pid).catch((e) => Promise.reject(friendly(e)));
	}

	setDmPersona(conversationId: Id, pid: string | null): Promise<void> {
		return this.client().setDmPersona(this.chan(conversationId), pid).catch((e) => Promise.reject(friendly(e)));
	}

	async joinInviteAs(code: string, persona: string | null, host?: string | null): Promise<Community> {
		const community = await this.acceptInvite(code, host);
		if (persona) await this.setCommunityPersona(community.id, persona);
		return community;
	}

	async createCommunityAs(name: string, host: string | null, persona: string | null): Promise<Community> {
		const community = await this.createCommunityOn(name, host);
		if (persona) await this.setCommunityPersona(community.id, persona);
		return community;
	}

	async openDirectConversationAs(userIds: Id[], persona: string | null, name?: string): Promise<DirectConversation> {
		const others = userIds.filter((u) => u !== this.client().fid);
		if (others.length > 1) return this.startGroup(others, name, persona);
		const dm = await this.openDirectConversation(userIds, name);
		// Their request, not accepted yet: there is nothing to present a persona in.
		if (dm.request) return dm;
		// A draft has no channel yet: its first message carries the persona (the app sends it then).
		if (persona && !dm.draft) await this.setDmPersona(dm.id, persona);
		return persona ? { ...dm, myPersona: persona } : dm;
	}

	async bots(): Promise<BotInfo[]> {
		return (await this.client().bots().catch((e) => Promise.reject(friendly(e)))).map(toBot);
	}

	async createBot(username: string, name: string): Promise<BotCreated> {
		const chat = this.client();
		let made: { bot: W.BotRecord; secret: string } | undefined;
		await this.sensitive(['createBot', username, name], async (proof) => void (made = await chat.createBot(username, name, proof ?? null)));
		return { bot: toBot(made!.bot), secret: made!.secret };
	}

	deleteBot(id: Id): Promise<void> {
		const chat = this.client();
		return this.sensitive(['deleteBot', id], (proof) => chat.deleteBot(id, proof ?? null));
	}

	async addBotKey(id: Id, name: string): Promise<KeyCreated> {
		const chat = this.client();
		let made: { key: W.BotKeyRecord; secret: string } | undefined;
		await this.sensitive(['addBotKey', id, name], async (proof) => void (made = await chat.addBotKey(id, name, proof ?? null)));
		return { key: { id: made!.key.id, name: made!.key.name, hint: made!.key.hint }, secret: made!.secret };
	}

	deleteBotKey(id: Id, key: Id): Promise<void> {
		const chat = this.client();
		return this.sensitive(['deleteBotKey', id, key], (proof) => chat.deleteBotKey(id, key, proof ?? null));
	}

	async sendCommand(conversationId: Id, command: CommandUse): Promise<void> {
		await this.client().sendCommand(this.chan(conversationId), { bot: command.bot, name: command.name, options: Object.fromEntries(command.options) });
	}

	async adminUsers(search: string): Promise<AdminUser[]> {
		return (await this.client().adminUsers(search.trim(), 1).catch((e) => Promise.reject(friendly(e)))).users.map(toAdminUser);
	}

	async adminUser(id: Id): Promise<AdminUserDetail> {
		const d = await this.client().adminUser(id).catch((e) => Promise.reject(friendly(e)));
		return {
			user: toAdminUser(d.user),
			passkeys: d.passkeys.map((p) => ({ id: p.id, name: p.name, created: p.created_at })),
			sessions: d.sessions.map((r) => ({ id: r.id, device: r.client_hint ?? 'Unknown device', lastActive: r.last_seen_at * 1000 }))
		};
	}

	async adminCreateUser(username: string, email: string, name: string): Promise<AdminUser> {
		return toAdminUser(await this.client().adminCreateUser(username.trim(), email.trim(), name.trim()).catch((e) => Promise.reject(friendly(e))));
	}

	async adminUpdateUser(id: Id, name: string, email: string): Promise<AdminUser> {
		const chat = this.client();
		let user: W.AdminUserRecord | undefined;
		await this.sensitive(['adminUpdateUser', id, name, email], async (proof) => void (user = await chat.adminUpdateUser(id, name.trim(), email.trim(), proof ?? null)));
		return toAdminUser(user!);
	}

	async adminSetDisabled(id: Id, disabled: boolean): Promise<AdminUser> {
		const chat = this.client();
		let user: W.AdminUserRecord | undefined;
		await this.sensitive(['adminSetDisabled', id, disabled], async (proof) => void (user = await chat.adminSetDisabled(id, disabled, proof ?? null)));
		return toAdminUser(user!);
	}

	async adminSetAdmin(id: Id, admin: boolean): Promise<AdminUser> {
		const chat = this.client();
		let user: W.AdminUserRecord | undefined;
		await this.sensitive(['adminSetAdmin', id, admin], async (proof) => void (user = await chat.adminSetAdmin(id, admin, proof ?? null)));
		return toAdminUser(user!);
	}

	adminDeleteUser(id: Id): Promise<void> {
		const chat = this.client();
		return this.sensitive(['adminDeleteUser', id], (proof) => chat.adminDeleteUser(id, proof ?? null));
	}

	async adminLoginLink(id: Id): Promise<AccessLink> {
		const chat = this.client();
		let l: W.RawAccessLink | undefined;
		await this.sensitive(['adminLoginLink', id], async (proof) => void (l = await chat.adminUserLoginLink(id, 60, proof ?? null)));
		return { url: l!.url, code: l!.token, expiresAt: l!.expires_at * 1000 };
	}

	adminRemovePasskey(id: Id, passkey: Id): Promise<void> {
		const chat = this.client();
		return this.sensitive(['adminRemovePasskey', id, passkey], (proof) => chat.adminRemovePasskey(id, passkey, proof ?? null));
	}

	adminRevokeSessions(id: Id, session: Id | null): Promise<void> {
		const chat = this.client();
		return this.sensitive(['adminRevokeSessions', id, session], (proof) => chat.adminRevokeSessions(id, session, proof ?? null));
	}

	async adminSignupLinks(): Promise<SignupLinkInfo[]> {
		return (await this.client().adminSignupLinks().catch((e) => Promise.reject(friendly(e)))).map(toSignupLink);
	}

	async adminCreateSignupLink(hours: number, uses: number): Promise<SignupLinkInfo> {
		return toSignupLink(await this.client().adminCreateSignupLink(hours, uses).catch((e) => Promise.reject(friendly(e))));
	}

	async adminServers(search: string, page: number): Promise<ServerList> {
		const list = await this.client().adminServers(search.trim(), page).catch((e) => Promise.reject(friendly(e)));
		return { ...list, servers: list.servers.map(toServer) };
	}

	async adminBlockServer(domain: string, subdomains: boolean, note: string): Promise<ServerInfo> {
		const chat = this.client();
		let server: W.ServerRecord | undefined;
		await this.sensitive(['adminBlockServer', domain, subdomains, note], async (proof) => void (server = await chat.adminBlockServer(domain, subdomains, note.trim() || null, proof ?? null)));
		return toServer(server!);
	}

	adminUnblockServer(domain: string): Promise<void> {
		const chat = this.client();
		return this.sensitive(['adminUnblockServer', domain], (proof) => chat.adminUnblockServer(domain, proof ?? null));
	}

	async adminReports(status: 'open' | 'closed', page: number): Promise<OperatorReportList> {
		const list = await this.client().adminReports(status, null, null, page).catch((e) => Promise.reject(friendly(e)));
		return { ...list, reports: list.reports.map(toReport) };
	}

	async adminReport(kind: OperatorReport['kind'], id: string): Promise<OperatorReportDetail> {
		return toReportDetail(await this.client().adminReport(kind, id).catch((e) => Promise.reject(friendly(e))));
	}

	async adminSetReportStatus(kind: OperatorReport['kind'], id: string, status: OperatorReport['status']): Promise<OperatorReportDetail> {
		return toReportDetail(await this.client().adminSetReportStatus(kind, id, status, null).catch((e) => Promise.reject(friendly(e))));
	}

	async adminCommunities(search: string, page: number): Promise<AdminCommunityList> {
		const list = await this.client().adminCommunities(search.trim(), page).catch((e) => Promise.reject(friendly(e)));
		return { ...list, communities: list.communities.map(toAdminCommunity) };
	}

	async adminCloseCommunity(id: Id, note: string): Promise<AdminCommunity> {
		const chat = this.client();
		let community: W.AdminCommunityRecord | undefined;
		await this.sensitive(['adminCloseCommunity', id, note], async (proof) => void (community = await chat.adminCloseCommunity(id, note.trim() || null, proof ?? null)));
		return toAdminCommunity(community!);
	}

	adminOpenCommunity(id: Id): Promise<void> {
		const chat = this.client();
		return this.sensitive(['adminOpenCommunity', id], (proof) => chat.adminOpenCommunity(id, proof ?? null));
	}

	adminDeleteCommunity(id: Id): Promise<void> {
		const chat = this.client();
		return this.sensitive(['adminDeleteCommunity', id], (proof) => chat.adminDeleteCommunity(id, proof ?? null));
	}

	async reportServer(domain: string, reason: string, comment: string): Promise<void> {
		await this.client().reportServer(domain, reason, comment || null).catch((e) => Promise.reject(friendly(e)));
	}

	async federationPolicy(communityId: Id): Promise<FederationPolicy> {
		const view = await this.client().getCommunity(communityId).catch((e) => Promise.reject(friendly(e)));
		return toPolicy(view.community.federation_policy);
	}

	async setFederationPolicy(communityId: Id, policy: FederationPolicy): Promise<void> {
		await this.client().setCommunityFederationPolicy(communityId, policy.mode, policy.domains).catch((e) => Promise.reject(friendly(e)));
		this.views.delete(communityId);
	}

	adminDeleteSignupLink(id: Id): Promise<void> {
		return this.client().adminDeleteSignupLink(id).catch((e) => Promise.reject(friendly(e)));
	}

	async adminSettings(): Promise<AdminSettings> {
		return toAdminSettings(await this.client().adminSettings().catch((e) => Promise.reject(friendly(e))));
	}

	async adminSetSettings(s: AdminSettings): Promise<AdminSettings> {
		const patch = { allow_signups: s.signups ? 'withToken' : 'disabled', email_login_codes: s.emailLoginCodes, community_creation: creationPolicy(s) };
		return toAdminSettings(await this.client().adminSetSettings(patch).catch((e) => Promise.reject(friendly(e))));
	}

	async adminLoginLinks(): Promise<AdminLinkInfo[]> {
		const links = await this.client().adminLoginLinks().catch((e) => Promise.reject(friendly(e)));
		return links.map((l) => ({ createdBy: l.created_by, createdAt: l.created_at * 1000, expiresAt: l.expires_at * 1000, used: l.session_record != null }));
	}

	async startAccountMove(newAccount: string): Promise<{ active: boolean; archive: { name: string; blob: Blob } }> {
		const chat = this.client();
		// A copy of the data first: it is also the step-up confirmation in the browser.
		const archive = await this.exportMyData();
		const status = await chat.requestAccountMove(newAccount).catch((e) => Promise.reject(friendly(e)));
		return { archive, active: status === 'active' };
	}

	async finishAccountMove(oldAccount: string): Promise<{ active: boolean }> {
		const status = await this.client().finishAccountMove(oldAccount).catch((e) => Promise.reject(friendly(e)));
		return { active: status === 'active' };
	}

	bringCommunities(oldAccount: string): Promise<Brought> {
		return this.client().bringCommunities(oldAccount).catch((e) => Promise.reject(friendly(e)));
	}

	finishMoveLink(newAccount: string): Promise<string | null> {
		return this.client().finishMoveLink(newAccount);
	}

	// --- ephemeral state ---------------------------------------------------

	async sendTyping(conversationId: Id): Promise<void> {
		await this.client().sendTyping(this.chan(conversationId));
	}

	async setPresence(presence: Presence): Promise<void> {
		// `offline` is how the app names Invisible; the server's word for it is `invisible`.
		await this.client().setPresence(wireStatus(presence));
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
		const channel = this.chan(conversationId);
		if (channel !== conversationId) await this.client().markThreadRead(channel, conversationId, messageId);
		else await this.client().markRead(conversationId, messageId);
	}

	// --- sessions, security, account ---------------------------------------

	async listSessions(): Promise<Session[]> {
		return (await this.client().listSessions()).map((r) => ({
			id: r.id,
			...(r.session_id ? { sessionId: r.session_id } : {}),
			device: r.client_hint ?? 'Unknown device',
			location: r.session_id ?? 'not activated',
			createdAt: r.issued_at * 1000,
			lastSeenAt: r.last_seen_at * 1000,
			current: r.current
		}));
	}

	async signOutDevice(session: Session): Promise<KeyRemoval> {
		const chat = this.client();
		try {
			if (session.sessionId) return await chat.signOutDevice(session.sessionId);
			// A session that never activated has no key to take away.
			await chat.revokeSession(session.id);
			return 'no_key';
		} catch (e) {
			throw friendly(e);
		}
	}

	async signOutOthers(): Promise<{ count: number; key: KeyRemoval }> {
		const chat = this.client();
		let done: { count: number; key: KeyRemoval } = { count: 0, key: 'no_key' };
		await this.sensitive(['signOutOthers'], async (proof) => void (done = await (proof ? chat.signOutOthers(proof) : chat.signOutOthers())));
		return done;
	}

	pendingSignOuts(): Promise<Id[]> {
		return this.client().pendingSignOuts();
	}

	async approvedThrough(sessions: Id[]): Promise<ApprovedDevice[]> {
		const list = await this.client().approvedThrough(sessions).catch((e) => Promise.reject(friendly(e)));
		return list.map((d) => ({
			sessionId: d.session_id,
			approvedAt: d.approved_at,
			byBackup: d.by_backup,
			current: d.current
		}));
	}

	async reportLost(lost: Id[], keep: Id[]): Promise<LostReport> {
		const chat = this.client();
		let report: LostReport | undefined;
		await this.sensitive(['reportLost', lost, keep], async (proof) => void (report = await (proof ? chat.reportLost(lost, keep, proof) : chat.reportLost(lost, keep))));
		return report!;
	}

	async securityInfo(): Promise<SecurityInfo> {
		const chat = this.client();
		const [status, services] = await Promise.all([chat.vaultStatus(), chat.listServices(chat.fid).catch(() => [])]);
		return { backupExists: status.exists, recoveryCode: status.has_recovery_code, services };
	}

	async needsPasskey(): Promise<boolean> {
		return this.client().needsPasskey().catch((e) => Promise.reject(friendly(e)));
	}

	async accountInfo(): Promise<AccountInfo> {
		const me = await this.client().accountMe().catch((e) => Promise.reject(friendly(e)));
		return {
			username: me.username,
			name: me.display_name,
			email: me.email ?? '',
			isAdmin: me.is_admin,
			passkeys: me.passkeys.map((p) => ({ id: p.id, name: p.name, created: p.created_at }))
		};
	}

	async updateAccount(name: string, email: string): Promise<void> {
		const chat = this.client();
		await this.sensitive(['updateAccount', name, email], async (proof) => void (await chat.updateAccount(name.trim(), email.trim(), proof ?? null)));
	}

	async newDeviceLink(): Promise<AccessLink> {
		const chat = this.client();
		let made: W.RawAccessLink | undefined;
		await this.sensitive(['newDeviceLink'], async (proof) => void (made = await chat.loginLink(15, proof ?? null)));
		const link = made!;
		// The device given the link proves its secret and is approved without asking (§4.2.7);
		// the fragment never reaches a server.
		return { url: `${link.url}#${PAIR_PARAM}=${chat.newDeviceLinkSecret()}`, code: link.token, expiresAt: link.expires_at * 1000 };
	}

	async cancelNewDeviceLink(code: string): Promise<void> {
		await this.client().cancelLoginLink(code).catch((e) => Promise.reject(friendly(e)));
	}

	async removePasskey(id: Id): Promise<void> {
		const chat = this.client();
		return this.sensitive(['removePasskey', id], (proof) => (proof ? chat.removePasskey(id, proof) : chat.removePasskey(id)));
	}

	managePasskeysLink(): string {
		// Not a login link: that takes a passkey, which a user without any cannot give. The
		// server redirects to the identity provider: the browser does not let the app find it.
		return `${this.env.origin}/.p2/core/v1/auth/passkeys`;
	}

	async passkeyLink(): Promise<string> {
		return this.client().passkeyLink().catch((e) => Promise.reject(friendly(e)));
	}

	async exportMyData(): Promise<{ name: string; blob: Blob }> {
		const chat = this.client();
		let bytes: Uint8Array = new Uint8Array();
		await this.sensitive(['exportMyData'], async (proof) => void (bytes = await (proof ? chat.exportData(proof) : chat.exportData())));
		return { name: this.mod.exportFileName(chat.fid), blob: new Blob([bytes as BlobPart], { type: 'application/gzip' }) };
	}

	async deleteMyAccount(): Promise<void> {
		const chat = this.client();
		await this.sensitive(['deleteMyAccount'], (proof) => (proof ? chat.deleteAccount(proof) : chat.deleteAccount()));
		await this.logout();
	}

	async previewSignIn(code: string): Promise<SignInRequest> {
		const p = await this.client().previewSignIn(code.trim()).catch((e) => Promise.reject(friendly(e)));
		return { device: p.client_hint ?? 'An unnamed device', expiresIn: p.expires_in };
	}

	async approveSignIn(code: string): Promise<void> {
		const chat = this.client();
		return this.sensitive(['approveSignIn', code], (proof) => (proof ? chat.approveSignIn(code.trim(), proof) : chat.approveSignIn(code.trim())));
	}

	async denySignIn(code: string): Promise<void> {
		await this.client().denySignIn(code.trim()).catch((e) => Promise.reject(friendly(e)));
	}

	qrCode(text: string): QrModules | null {
		const qr = this.mod.qrCode(text);
		return qr ? { size: qr.size, modules: Array.from(qr.modules, (m) => m === 1) } : null;
	}

	// --- sign in without the redirect --------------------------------------

	private device?: { epoch: number; attempt: W.WasmDeviceSignIn };
	private deviceEpoch = 0;

	async startDeviceSignIn(): Promise<SignInCode> {
		const attempt = await this.mod.DeviceSignIn.start(this.env.origin, CLIENT_HINT).catch((e) => Promise.reject(friendly(e)));
		this.device = { epoch: ++this.deviceEpoch, attempt };
		return { code: attempt.userCode, url: attempt.verificationUriComplete, expiresIn: attempt.expiresIn };
	}

	async finishDeviceSignIn(): Promise<void> {
		const device = this.device;
		if (!device) throw new Error('There is no sign-in waiting.');
		const deadline = Date.now() + device.attempt.expiresIn * 1000;
		for (;;) {
			await new Promise((r) => setTimeout(r, device.attempt.interval * 1000));
			if (this.deviceEpoch !== device.epoch) throw new Error('The sign-in was cancelled.');
			if (Date.now() >= deadline) throw new Error('Nobody approved the sign-in in time. Try again.');
			const signedIn = await device.attempt.poll().catch((e) => Promise.reject(friendly(e)));
			if (!signedIn) continue;
			this.device = undefined;
			await this.signIn(signedIn);
			return;
		}
	}

	cancelDeviceSignIn(): void {
		this.deviceEpoch++;
		this.device = undefined;
	}

	async openSignInCode(input: string): Promise<void> {
		const secret = new RegExp(`[#&]${PAIR_PARAM}=([^&\\s]+)`).exec(input)?.[1];
		// Nothing is waited for before the tab opens, or the browser blocks it.
		let link: string;
		try {
			link = this.mod.oneTimeLink(this.env.origin, input.trim());
		} catch (e) {
			throw friendly(e);
		}
		if (secret) this.env.storage.setItem(PAIR_KEY, secret);
		else this.env.storage.removeItem(PAIR_KEY);
		(this.env.open ?? this.env.navigate)(link);
	}

	// --- profiles and status -----------------------------------------------

	async profileOf(user: Id, scope: ProfileScope): Promise<ProfileView> {
		const chat = this.client();
		let fid: string;
		let server: string;
		try {
			[, server] = /^[^@]+@(.+)$/.exec(user) ?? [];
			fid = user;
			if (!server) throw new Error();
		} catch {
			throw new Error('That is not a valid address.');
		}
		let note: string | undefined;
		const root = await chat.getProfile(fid).catch((e) => {
			note = `${server} could not be asked for the full profile (${e instanceof Error ? e.message : e}); this is what is known.`;
			return null;
		});
		if (root) note = profileNote(root);
		let name: string | null | undefined = root?.display_name?.trim() || null;
		let roles: Role[] = [];
		let joined: number | undefined;
		let nick = false;
		if (scope.communityId) {
			const m = await chat.getMember(scope.communityId, fid).catch(() => null);
			if (m) {
				joined = m.joined_at;
				if (m.nick?.trim()) {
					name = m.nick.trim();
					nick = true;
				}
				const view = this.views.get(scope.communityId) ?? (await this.view(scope.communityId).catch(() => null));
				if (view) {
					roles = toMembers([], view.roles ?? []).roles.filter((r) => m.roles.includes(r.id));
					roles.sort((a, b) => b.position - a.position);
				}
			}
		}
		const mine = await chat.listCommunities();
		const mutual =
			fid === chat.fid
				? mine
				: (await Promise.all(mine.map(async (c) => ((await chat.getMember(c.id, fid).then(() => true, () => false)) ? c : null)))).filter((c) => c !== null);
		if (!root && mutual.length === 0 && joined === undefined) note ??= 'Nothing more is known about this person.';
		let own: Partial<ProfileFields> | undefined;
		if (root && fid === chat.fid) {
			const { name: chosen, ...rest } = toOwnProfile(root).fields;
			own = nick ? rest : { name: chosen, ...rest };
		}
		return {
			...(own ? { mine: own } : {}),
			user: userOf(fid, name),
			root: fid,
			server,
			hasBanner: !!root?.banner,
			hasAvatar: !!root?.avatar,
			...(root?.bio ? { bio: root.bio } : {}),
			mutual: mutual.map(toCommunity),
			roles,
			...(joined !== undefined ? { joined } : {}),
			...(root?.created_at ? { created: root.created_at } : {}),
			...(note ? { note } : {})
		};
	}

	async myProfile(): Promise<OwnProfile> {
		const chat = this.client();
		return toOwnProfile(await chat.getProfile(chat.fid));
	}

	async uploadProfilePicture(file: File): Promise<{ id: string; picture: Blob }> {
		const made = await this.client()
			.uploadPicture(new Uint8Array(await file.arrayBuffer()), file.type)
			.catch((e) => Promise.reject(friendly(e)));
		return { id: made.id, picture: new Blob([made.data as BlobPart]) };
	}

	async saveProfile(values: Partial<ProfileFields>): Promise<OwnProfile> {
		return this.keepOwn(await this.client().editProfile(toWireFields(values, null)).catch((e) => Promise.reject(friendly(e))));
	}

	async confirmProfile(values: Partial<ProfileFields>): Promise<OwnProfile> {
		return this.keepOwn(await this.client().confirmProfile(toWireFields(values, '')).catch((e) => Promise.reject(friendly(e))));
	}

	async ownProfileShown(shown: Partial<ProfileFields>): Promise<OwnProfile> {
		return this.keepOwn((await this.client().ownProfileShown(toWireFields(shown, ''))).profile);
	}

	/** The own profile as it is now, for the names and pictures asked for from here on. */
	private keepOwn(p: W.Profile): OwnProfile {
		this.forgetPictures(p.fid);
		this.profiles.set(p.fid, { at: Date.now(), asked: Promise.resolve(p) });
		return toOwnProfile(p);
	}

	private async upload(file: File): Promise<string> {
		return this.client().uploadImage(new Uint8Array(await file.arrayBuffer()), file.type);
	}

	private forgetPictures(user: Id) {
		for (const key of [...this.pictures.keys()]) if (key.includes(JSON.stringify(user))) this.pictures.delete(key);
		this.profiles.delete(user);
	}

	async loadStatus(): Promise<UserStatus> {
		return toStatus(await this.client().status());
	}

	async setStatus(status: UserStatus): Promise<UserStatus> {
		return toStatus(await this.client().setStatus(fromStatus(status)).catch((e) => Promise.reject(friendly(e))));
	}

	subscribe(listener: (event: BackendEvent) => void): Unsubscribe {
		this.listeners.add(listener);
		const early = this.early;
		this.early = [];
		for (const e of early) listener(e);
		return () => this.listeners.delete(listener);
	}
}
