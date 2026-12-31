// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { DEFAULT_FILE_LIMIT, type FileLimit } from '../logic/files';
import type { StuckTrace } from '../logic/rescue';
import type { Lookup } from '../logic/write';
import type { Restored } from '../logic/backup';
import type { Brought, Backend, Unsubscribe } from './backend';
import type { VoiceEngine } from '../voice/types';
import { draftOf } from '../logic/dm-draft';
import { parseToken } from '../logic/expressions';
import { chosenReaction, reactionKey, toggleReaction } from '../logic/reactions';
import type { UserStatus } from '../logic/status';
import type { PushTarget } from '../logic/push';
import type {
	SignedOutBy,
	OldBackup,
	LostReport,
	LostBackup,
	KeyRemoval,
	ApprovedDevice,
	AccessLink,
	CustomEmoji,
	EmojiGroup,
	EmojiPicture,
	Expressions,
	MdBlock,
	MdInline,
	Sticker,
	AccountInfo,
	OwnProfile,
	ProfileFields,
	ProfileScope,
	ProfileView,
	QrModules,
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
	PersonaInfo,
	SignupLinkInfo,
	SecurityInfo,
	SignInCode,
	SignInRequest,
	Approval,
	BackupStatus,
	BackupWrapper,
	DmInvite,
	DmPrivacy,
	DmRequest,
	RequestText,
	NotifSettings,
	RailEntry,
	ReadReceipt,
	ReceiptSettings,
	SignInNotice,
	Attachment,
	AuthStatus,
	BackendEvent,
	Category,
	Channel,
	Community,
	DirectConversation,
	Id,
	InvitePreview,
	Member,
	Message,
	PictureRef,
	ParticipantChange,
	Pin,
	MessagePage,
	BotCommand,
	NewMessage,
	Presence,
	ReadState,
	Role,
	Session,
	User,
	AuditPage,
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
	ThreadEdit,
	ThreadInfo,
	UnavailableHost,
	Held
} from './types';
import { DOUBT_NOTE } from '../logic/own-profile';

export interface MockOptions {
	/** Artificial delay for every call, in ms. */
	latencyMs?: number;
	/** Whether to emit simulated typing and incoming messages. */
	simulate?: boolean;
}

const ME = 'u-me';
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function mockPicture(kind?: 'avatar' | 'banner'): Blob {
	const svg =
		kind === 'banner'
			? '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><defs><linearGradient id="g"><stop offset="0" stop-color="#e0649a"/><stop offset="1" stop-color="#f4c542"/></linearGradient></defs><rect width="400" height="120" fill="url(#g)"/></svg>'
			: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#1f9d6b"/><circle cx="32" cy="26" r="12" fill="#fff"/></svg>';
	return new Blob([svg], { type: 'image/svg+xml' });
}

function mulberry32(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** The one person of the mock with a profile picture and banner. */
const PICTURED = 'u-cy';

const USERS: User[] = [
	{ id: ME, handle: 'mira@harmony.example', displayName: 'Mira Voss', presence: 'online', statusText: 'Tinkering' },
	{ id: 'u-ada', handle: 'ada@harmony.example', displayName: 'Ada Lindqvist', presence: 'online' },
	{ id: 'u-bo', handle: 'bo@harmony.example', displayName: 'Bo Takahashi', presence: 'idle' },
	{ id: 'u-cy', handle: 'cy@chat.example.net', displayName: 'Cy Okafor', presence: 'online', statusText: 'Reviewing PRs' },
	{ id: 'u-dee', handle: 'dee@harmony.example', displayName: 'Dee Marchetti', presence: 'dnd', statusText: 'Deep work' },
	{ id: 'u-eli', handle: 'eli@chat.example.net', displayName: 'Eli Brandt', presence: 'offline' },
	{ id: 'u-fay', handle: 'fay@harmony.example', displayName: 'Fay Novak', presence: 'online' },
	{ id: 'u-gus', handle: 'gus@elsewhere.example', displayName: 'Gus Almeida', presence: 'offline' },
	{ id: 'u-hana', handle: 'hana@elsewhere.example', displayName: 'Hana Ito', presence: 'idle' },
	{ id: 'u-ivo', handle: 'ivo@harmony.example', displayName: 'Ivo Petrov', presence: 'online' }
];

const PHRASES = [
	'Has anyone tried the new release yet?',
	'I pushed a fix for that earlier, can you pull and check?',
	'That makes sense. I would keep it simple for now.',
	'Lunch break, back in 20.',
	'The build is green again 🎉',
	'Can we move the sync to Thursday?',
	'I will write that up in the docs tonight.',
	'Good catch, thanks!',
	'Not sure yet, I need to look at the logs.',
	'Here is the diagram from yesterday.',
	'Works on my machine, but I will test on the other laptop too.',
	'+1 from me',
	'Could you share the link again?',
	'Just noticed a typo in the readme, fixing it now.',
	'Anyone up for a quick call?',
	'This is the nicest solution so far.',
	'Let me think about that and get back to you.',
	'Merged. Thanks everyone.',
	'The new colours look great in dark mode.',
	'I have a few ideas for the onboarding flow.'
];

const REACTIONS = ['👍', '🎉', '❤️', '😄', '👀', '🚀'];

interface CommunityData {
	community: Community;
	roles: Role[];
	members: Member[];
	categories: Category[];
	channels: Channel[];
}

const ALL_PERMS: ModPerms = {
	auditLog: true, reports: true, manageCommunity: true, manageChannels: true, kick: true, ban: true, manageRoles: true,
	bypassSlowmode: true, manageExpressions: true, pinMessages: true, manageMessages: true, mentionEveryone: true,
	owner: true, createInvite: true, manageWebhooks: true, createThreads: true, sendInThreads: true,
	manageThreads: true, postAnnouncements: true
};

/** The emoji and sticker each seeded community starts with. */
const SEEDED: Record<Id, [string, string]> = { 'co-cafe': ['latte', 'cheers'], 'co-rust': ['crab', 'ferris'] };

/** A small picture for an emoji of the mock: a disc in a colour of its own. */
function emojiPicture(id: Id): Blob {
	const hue = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
	return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="hsl(${hue} 70% 50%)"/><circle cx="22" cy="26" r="5" fill="#fff"/><circle cx="42" cy="26" r="5" fill="#fff"/><path d="M18 40q14 14 28 0" stroke="#fff" stroke-width="5" fill="none"/></svg>`], { type: 'image/svg+xml' });
}

/** Voice for the mock: calls can be started (the button shows) but nothing connects. */
const mockVoice = {
	available: async () => true,
	onChange: () => () => {},
	room: () => [],
	busyRooms: () => [],
	speaking: () => [],
	own: () => null,
	status: () => ({ state: 'new', keysReady: false }),
	tiles: () => [],
	active: () => null,
	dmCalls: () => [],
	records: async () => ({ items: [], next: null }),
	join: async () => {
		throw new Error('The mock has no media.');
	}
} as unknown as VoiceEngine;

export class MockBackend implements Backend {
	voice(): VoiceEngine {
		return mockVoice;
	}

	private latency: number;
	private listeners = new Set<(e: BackendEvent) => void>();
	private users = new Map<Id, User>(USERS.map((u) => [u.id, { ...u }]));
	private communities = new Map<Id, CommunityData>();
	private dms: DirectConversation[] = [];
	private messages = new Map<Id, Message[]>();
	private readStates = new Map<Id, ReadState>();
	private invites = new Map<string, Id>();
	private sessions: Session[] = [];
	private counter = 0;
	private timers: ReturnType<typeof setTimeout>[] = [];
	private interval?: ReturnType<typeof setInterval>;
	private rand = mulberry32(42);
	private loggedIn = typeof window === 'undefined' || !window.localStorage?.getItem('mock-signed-out');
	/** The key backup: its wrappers, and the recovery codes by wrapper. */
	// In the browser the account has a backup, unless `mock-no-backup` is in its storage.
	private backup: BackupWrapper[] =
		typeof window !== 'undefined' && !window.localStorage?.getItem('mock-no-backup') ? [{ id: 'wrap0', kind: 'recoveryCode', createdAt: Date.parse('2026-01-01') }] : [];
	private recoveryCodes = new Map<Id, string>();
	/** The replaced backups and what opened them. */
	private oldBackups: OldBackup[] = [];
	private oldWrappers: BackupWrapper[] = [];
	/** What the backup says besides its wrappers (`mockBackup` sets it). */
	private backupFlags = { needsNewWay: false, waitsForKey: false, foreign: false };
	private pending: Id[] = [];
	private signedOut: SignedOutBy | null = null;
	/** Whether the server can take keys away (`mockRevocations` sets it). */
	private revocations = true;
	/** Which sessions were approved through which; one of them has ended since. */
	private approvals: { through: Id; sessionId: Id; approvedAt: number }[] = [];
	/** What a sign-out or a loss does with the key (`mockOutcome` sets it). */
	private outcome: { key: KeyRemoval; backup?: LostBackup } = { key: 'revoked' };

	constructor(opts: MockOptions = {}) {
		this.latency = opts.latencyMs ?? 120;
		this.seed();
		if (opts.simulate ?? true) this.startSimulation();
	}

	/** Stops the simulation timers. */
	dispose() {
		if (this.interval) clearInterval(this.interval);
		this.timers.forEach(clearTimeout);
		this.listeners.clear();
	}

	// --- seeding ---------------------------------------------------------

	private nextId(prefix: string) {
		return prefix + String(++this.counter).padStart(6, '0');
	}

	private pick<T>(arr: T[]): T {
		return arr[Math.floor(this.rand() * arr.length)];
	}

	private seed() {
		const now = Date.now();
		this.addCommunity(
			'co-hw',
			'Open Hardware Club',
			['u-ada', 'u-bo', 'u-cy', 'u-dee', 'u-eli', 'u-fay', 'u-ivo'],
			{ admin: ['u-ada'], mod: ['u-cy', 'u-dee'] },
			[
				['Info', ['welcome', 'announcements']],
				['Workshop', ['general', 'pcb-design', 'firmware', 'show-and-tell']],
				['Off topic', ['music', 'memes']]
			],
			now
		);
		this.addCommunity(
			'co-cafe',
			'Fediverse Café',
			['u-bo', 'u-fay', 'u-gus', 'u-hana', 'u-ivo'],
			{ admin: ['u-fay'], mod: ['u-hana'] },
			[
				['Lounge', ['hello', 'general', 'recommendations']],
				['Projects', ['servers', 'clients']]
			],
			now
		);
		this.addCommunity(
			'co-rust',
			'Rust Reading Group',
			['u-ada', 'u-cy', 'u-gus', 'u-eli'],
			{ admin: ['u-cy'], mod: [] },
			[['Study', ['chapters', 'exercises', 'questions']]],
			now
		);

		const dmDefs: [string, 'dm' | 'group', string[], string | undefined][] = [
			['dm-ada', 'dm', ['u-ada'], undefined],
			['dm-bo', 'dm', ['u-bo'], undefined],
			['dm-fay', 'dm', ['u-fay'], undefined],
			['dm-grp', 'group', ['u-cy', 'u-dee', 'u-ivo'], 'Weekend build crew']
		];
		for (const [id, kind, others, name] of dmDefs) {
			this.dms.push({ id, kind, name, memberIds: [ME, ...others], lastMessageAt: now });
			this.messages.set(id, this.generate(id, [ME, ...others], 30, now - 2 * DAY));
			this.touchDm(id);
		}

		// A few unread markers and a mention for the demo.
		this.setUnread('ch-co-hw-announcements', 3, 1);
		this.setUnread('ch-co-hw-pcb-design', 5, 0);
		this.setUnread('ch-co-cafe-general', 2, 0);
		this.setUnread('dm-ada', 2, 0);
		this.setUnread('dm-grp', 7, 0);

		this.sessions = [
			{ id: 's-1', sessionId: 'sid-1', device: 'Firefox on Linux', location: 'Stockholm, SE', createdAt: now - 2 * HOUR, lastSeenAt: now, current: true },
			{ id: 's-2', sessionId: 'sid-2', device: 'Harmony Desktop on Linux', location: 'Stockholm, SE', createdAt: now - 9 * DAY, lastSeenAt: now - 3 * HOUR, current: false },
			{ id: 's-3', sessionId: 'sid-3', device: 'Chrome on Android', location: 'Uppsala, SE', createdAt: now - 21 * DAY, lastSeenAt: now - 2 * DAY, current: false }
		];
		this.approvals = [
			{ through: 'sid-2', sessionId: 'sid-3', approvedAt: now - 8 * DAY },
			{ through: 'sid-2', sessionId: 'sid-gone', approvedAt: now - 5 * DAY }
		];
	}

	private setUnread(conversationId: Id, unread: number, mentions: number) {
		if (this.messages.has(conversationId)) {
			this.readStates.set(conversationId, { conversationId, lastReadId: null, unread, mentions });
		}
	}

	private addCommunity(
		id: Id,
		name: string,
		memberIds: Id[],
		special: { admin: Id[]; mod: Id[] },
		layout: [string, string[]][],
		now: number
	) {
		const roles: Role[] = [
			{ id: `${id}-admin`, name: 'Admin', color: '#e5846b', position: 0, hoist: true },
			{ id: `${id}-mod`, name: 'Moderator', color: '#5fb3a1', position: 1, hoist: true },
			{ id: `${id}-member`, name: 'Member', position: 2, hoist: false }
		];
		const members: Member[] = [ME, ...memberIds].map((uid) => ({
			userId: uid,
			roleIds: special.admin.includes(uid) || (uid === ME && id === 'co-hw')
				? [`${id}-admin`]
				: special.mod.includes(uid)
					? [`${id}-mod`]
					: [`${id}-member`]
		}));
		const categories: Category[] = [];
		const channels: Channel[] = [];
		layout.forEach(([catName, chans], ci) => {
			const catId = `cat-${id}-${ci}`;
			categories.push({ id: catId, communityId: id, name: catName, position: ci });
			chans.forEach((chName, i) => {
				const chId = `ch-${id}-${chName}`;
				channels.push({
					id: chId,
					communityId: id,
					categoryId: catId,
					name: chName,
					...(chName === 'firmware' ? { private: true } : {}),
					topic: i === 0 ? `Talk about ${chName.replace(/-/g, ' ')}` : undefined,
					position: i
				});
				this.messages.set(
					chId,
					this.generate(chId, [ME, ...memberIds], 45 + Math.floor(this.rand() * 40), now - 3 * DAY)
				);
			});
		});
		this.communities.set(id, {
			community: { id, name, ownerId: special.admin[0] ?? ME },
			roles,
			members,
			categories,
			channels
		});
	}

	/** Generates a plausible history ending shortly before `end`. */
	private generate(conversationId: Id, authors: Id[], count: number, start: number): Message[] {
		const out: Message[] = [];
		let t = start;
		const span = Date.now() - 20 * MIN - start;
		for (let i = 0; i < count; i++) {
			t += (span / count) * (0.4 + this.rand() * 1.2);
			// Bursts by one author make grouping visible.
			const author = i > 0 && this.rand() < 0.4 ? out[i - 1].authorId : this.pick(authors);
			if (i > 0 && author === out[i - 1].authorId) t = Math.min(out[i - 1].createdAt + 40_000 + this.rand() * 4 * MIN, Date.now() - 20 * MIN);
			const m: Message = {
				id: this.nextId('m'),
				conversationId,
				authorId: author,
				content: this.pick(PHRASES),
				createdAt: Math.round(t),
				reactions: [],
				attachments: [],
				delivery: 'sent'
			};
			if (i > 3 && this.rand() < 0.12) m.replyTo = out[i - 1 - Math.floor(this.rand() * 3)].id;
			if (this.rand() < 0.15) {
				const emoji = this.pick(REACTIONS);
				m.reactions = [{ emoji, userIds: authors.filter(() => this.rand() < 0.4).slice(0, 4) }].filter((r) => r.userIds.length);
			}
			if (this.rand() < 0.07) {
				m.attachments = [
					this.rand() < 0.5
						? { id: this.nextId('a'), name: 'board-v3.pdf', size: 482_113, mime: 'application/pdf' }
						: { id: this.nextId('a'), name: 'photo-of-prototype.jpg', size: 2_104_332, mime: 'image/jpeg' }
				];
			}
			if (i === count - 1 && conversationId === 'ch-co-hw-announcements') m.content = 'Welcome to the club, @Mira. Please read the rules in #welcome.';
			out.push(m);
		}
		return out;
	}

	private touchDm(id: Id) {
		const dm = this.dms.find((d) => d.id === id);
		const list = this.messages.get(id);
		if (dm && list?.length) dm.lastMessageAt = list[list.length - 1].createdAt;
	}

	// --- simulation ------------------------------------------------------

	private startSimulation() {
		this.interval = setInterval(() => this.simulateOnce(), 11_000);
		this.timers.push(setTimeout(() => this.simulateOnce(), 4000));
	}

	private simulateOnce() {
		const ids = [...this.messages.keys()];
		const conversationId = this.pick(ids);
		const members = this.participants(conversationId).filter((u) => u !== ME);
		if (!members.length) return;
		const userId = this.pick(members);
		this.emit({ type: 'typing', conversationId, userId });
		this.timers.push(
			setTimeout(() => {
				const m = this.append(conversationId, userId, this.pick(PHRASES));
				this.emit({ type: 'message.created', message: m });
			}, 2500)
		);
	}

	private participants(conversationId: Id): Id[] {
		const dm = this.dms.find((d) => d.id === conversationId);
		if (dm) return dm.memberIds;
		for (const c of this.communities.values()) {
			if (c.channels.some((ch) => ch.id === conversationId)) return c.members.map((m) => m.userId);
		}
		return [];
	}

	/** The threads of each channel; a thread's messages are kept under its id like a channel's. */
	private threadsOf = new Map<Id, ThreadInfo[]>();

	private threadById(id: Id): ThreadInfo | undefined {
		for (const list of this.threadsOf.values()) {
			const t = list.find((x) => x.id === id);
			if (t) return t;
		}
		return undefined;
	}

	private addThread(channelId: Id, name: string, origin?: Id): ThreadInfo {
		const now = Date.now();
		const t: ThreadInfo = {
			id: this.nextId('t'),
			channelId,
			name,
			ownerId: ME,
			...(origin ? { origin } : {}),
			archived: false,
			locked: false,
			autoArchiveMinutes: 1440,
			lastActivity: now,
			messageCount: 0,
			createdAt: now,
			mentionCount: 0
		};
		this.threadsOf.set(channelId, [t, ...(this.threadsOf.get(channelId) ?? [])]);
		this.emit({ type: 'thread.changed', thread: structuredClone(t) });
		return t;
	}

	private append(conversationId: Id, authorId: Id, content: string, extra: Partial<Message> = {}): Message {
		const m: Message = {
			id: this.nextId('m'),
			conversationId,
			authorId,
			content,
			createdAt: Date.now(),
			reactions: [],
			attachments: [],
			delivery: 'sent',
			...extra
		};
		const list = this.messages.get(conversationId) ?? [];
		list.push(m);
		this.messages.set(conversationId, list);
		this.touchDm(conversationId);
		const thread = this.threadById(conversationId);
		if (thread) {
			m.inThread = true;
			thread.messageCount += 1;
			thread.lastActivity = m.createdAt;
			thread.lastMessage = m.id;
			if (authorId === ME) thread.lastRead = m.id;
			this.emit({ type: 'thread.changed', thread: structuredClone(thread) });
		}
		if (authorId !== ME) {
			const rs = this.readStates.get(conversationId) ?? { conversationId, lastReadId: null, unread: 0, mentions: 0 };
			this.readStates.set(conversationId, { ...rs, unread: rs.unread + 1 });
		}
		return m;
	}

	private emit(e: BackendEvent) {
		this.listeners.forEach((l) => l(e));
	}

	private async delay<T>(value: T): Promise<T> {
		if (this.latency > 0) await new Promise((r) => setTimeout(r, this.latency));
		return structuredClone(value);
	}

	private community(id: Id): CommunityData {
		const c = this.communities.get(id);
		if (!c) throw new Error('Unknown community');
		return c;
	}

	private find(conversationId: Id, messageId: Id): Message {
		const m = this.messages.get(conversationId)?.find((x) => x.id === messageId);
		if (!m) throw new Error('Unknown message');
		return m;
	}

	// --- Backend ---------------------------------------------------------

	getAuthStatus(): Promise<AuthStatus> {
		return this.delay(
			this.loggedIn ? { authenticated: true, user: this.users.get(ME) } : { authenticated: false }
		);
	}

	async startLogin(): Promise<void> {
		// The real backend redirects to the home server's OIDC flow.
		this.loggedIn = true;
		await this.delay(null);
	}

	pendingReturn(): string | undefined {
		return undefined;
	}

	isConfirmation(): boolean {
		return false;
	}

	keepConfirmation(): boolean {
		return false;
	}

	async completeLogin(): Promise<string | undefined> {
		this.loggedIn = true;
		return this.delay(undefined);
	}

	async logout(first?: () => Promise<void>): Promise<KeyRemoval | undefined> {
		await first?.();
		this.loggedIn = false;
		await this.delay(null);
		return this.outcome.key;
	}

	// --- device approval: the mock's one device is approved ----------------

	approvalStatus(): Promise<Approval> {
		return this.delay('approved' as Approval);
	}

	waitingSignIns(): Promise<SignInNotice[]> {
		return this.delay([]);
	}

	startVerification(): Promise<string> {
		return this.delay('123456');
	}

	async approveDevice(session: Id): Promise<void> {
		await this.delay(null);
		this.emit({ type: 'signin.approved', session });
	}

	async rejectSignIn(): Promise<void> {
		await this.delay(null);
	}

	backupStatus(): Promise<BackupStatus> {
		return this.delay(this.backupState());
	}

	private backupState(): BackupStatus {
		const exists = this.backup.length > 0;
		return {
			exists,
			hasPasskey: this.backup.some((w) => w.kind === 'passkey'),
			hasRecoveryCode: this.backup.some((w) => w.kind === 'recoveryCode'),
			holdsKey: exists,
			records: exists ? 12 : 0,
			...this.backupFlags,
			old: this.oldBackups
		};
	}

	private backupChanged() {
		this.emit({ type: 'backup.changed', status: structuredClone(this.backupState()) });
	}

	/** A new way to open the backup ends the need for one. */
	private newWay() {
		if (this.backupFlags.waitsForKey) {
			throw new Error('The new key for your backup has not reached this device yet. Open Harmony on another of your devices, then try again.');
		}
		this.backupFlags.needsNewWay = false;
		this.backupChanged();
	}

	backupWrappers(): Promise<BackupWrapper[]> {
		return this.delay([...this.backup]);
	}

	addBackupPasskey(): Promise<BackupWrapper> {
		const w: BackupWrapper = { id: this.nextId('wrap'), kind: 'passkey', rpId: 'localhost', createdAt: Date.now() };
		this.backup.push(w);
		this.newWay();
		return this.delay(w);
	}

	createRecoveryCode(): Promise<string> {
		const w: BackupWrapper = { id: this.nextId('wrap'), kind: 'recoveryCode', createdAt: Date.now() };
		const code = Array.from({ length: 4 }, () => Math.floor(this.rand() * 0x10000).toString(16).padStart(4, '0').toUpperCase()).join('-');
		this.backup = this.backup.filter((x) => x.kind !== 'recoveryCode');
		this.backup.push(w);
		this.recoveryCodes = new Map([[w.id, code]]);
		this.newWay();
		return this.delay(code);
	}

	async removeBackupWrapper(id: Id): Promise<void> {
		this.backup = this.backup.filter((w) => w.id !== id);
		this.recoveryCodes.delete(id);
		await this.delay(null);
	}

	async deleteBackup(): Promise<void> {
		this.backup = [];
		this.oldBackups = [];
		this.oldWrappers = [];
		this.backupFlags = { needsNewWay: false, waitsForKey: false, foreign: false };
		this.recoveryCodes.clear();
		this.backupChanged();
		await this.delay(null);
	}

	backUpKeys(): Promise<number> {
		return this.delay(0);
	}

	async restoreWithPasskey(): Promise<Restored> {
		if (!this.backup.some((w) => w.kind === 'passkey')) throw new Error('The key backup has no passkey of this site.');
		return this.delay({ keys: 0, skipped: 0 });
	}

	async restoreWithRecoveryCode(code: string): Promise<Restored> {
		if (![...this.recoveryCodes.values()].includes(code)) throw new Error('That recovery code is not right.');
		return this.delay({ keys: 0, skipped: 0 });
	}

	async approveWithPasskey(): Promise<void> {
		throw new Error('The mock has no key backup.');
	}

	async approveWithRecoveryCode(): Promise<void> {
		throw new Error('The mock has no key backup.');
	}

	async startFresh(): Promise<void> {
		await this.delay(null);
	}

	/** The mock's servers all answer. */
	unavailableHosts(): Promise<UnavailableHost[]> {
		return this.delay([]);
	}

	listCommunities(): Promise<Community[]> {
		return this.delay([...this.communities.values()].map((c) => c.community));
	}

	async createCommunity(name: string): Promise<Community> {
		const id = this.nextId('co-');
		const chId = `ch-${id}-general`;
		const catId = `cat-${id}-0`;
		const me = this.users.get(ME)!;
		this.communities.set(id, {
			community: { id, name, ownerId: me.id },
			roles: [
				{ id: `${id}-admin`, name: 'Admin', color: '#e5846b', position: 0, hoist: true },
				{ id: `${id}-member`, name: 'Member', position: 1, hoist: false }
			],
			members: [{ userId: ME, roleIds: [`${id}-admin`] }],
			categories: [{ id: catId, communityId: id, name: 'Text', position: 0 }],
			channels: [{ id: chId, communityId: id, categoryId: catId, name: 'general', position: 0 }]
		});
		this.messages.set(chId, []);
		return this.delay(this.community(id).community);
	}

	listChannels(communityId: Id) {
		const c = this.community(communityId);
		// As the real host's list: the voice channels apart, in their order.
		const voice = c.channels.filter((x) => x.kind === 'voice').sort((a, b) => a.position - b.position);
		return this.delay({ categories: c.categories, channels: c.channels.filter((x) => x.kind !== 'voice'), voice });
	}

	async createChannel(communityId: Id, name: string, categoryId: Id | null, opts: { kind?: 'text' | 'announcement' | 'forum' | 'voice'; topic?: string } = {}): Promise<Channel> {
		const c = this.community(communityId);
		const clean = name.trim().toLowerCase().replace(/\s+/g, '-');
		const ch: Channel = {
			id: `ch-${communityId}-${clean}-${++this.counter}`,
			communityId,
			categoryId,
			name: clean,
			position: c.channels.filter((x) => x.categoryId === categoryId).length
		};
		if (opts.kind && opts.kind !== 'text') ch.kind = opts.kind;
		if (opts.topic?.trim()) ch.topic = opts.topic.trim();
		c.channels.push(ch);
		this.messages.set(ch.id, []);
		// A voice channel is not one of the text list's: the caller loads the list again.
		if (ch.kind !== 'voice') this.emit({ type: 'channel.created', channel: ch });
		return this.delay(ch);
	}

	/** Of a private channel, the mock's readers are its community's admins and mods, and you. */
	async channelReaders(channelId: Id): Promise<Id[] | null> {
		for (const c of this.communities.values()) {
			const channel = c.channels.find((ch) => ch.id === channelId);
			if (!channel) continue;
			const members = channel.private ? c.members.filter((m) => m.userId === ME || m.roleIds.some((r) => /-(admin|mod)$/.test(r))) : c.members;
			return this.delay(members.map((m) => m.userId).sort());
		}
		return this.delay(null);
	}

	listMembers(communityId: Id) {
		const c = this.community(communityId);
		const users = c.members.map((m) => this.users.get(m.userId)!);
		const mine = this.communityPersonas.get(communityId);
		const marked = mine ? this.personaList.find((p) => p.pid === mine) : undefined;
		const members = c.members.map((m) => (m.userId === ME && marked ? { ...m, persona: { pid: marked.pid, ...(marked.displayName ? { displayName: marked.displayName } : {}) } } : m));
		return this.delay({ roles: c.roles, members, users, manageExpressions: true, perms: ALL_PERMS, ...(marked ? { myPersona: marked.pid } : {}) });
	}

	/** The emoji and stickers of each community; the first ask seeds a few. */
	private expressions = new Map<Id, Expressions>();

	/** Conversations where the emoji of other communities cannot be sent (`mockNoPictures`). */
	private noPictures = new Set<Id>();

	/** The community a channel or thread is in; none for a DM. */
	private communityOfChannel(conversationId: Id): Id | undefined {
		const channel = this.threadById(conversationId)?.channelId ?? conversationId;
		return [...this.communities.values()].find((c) => c.channels.some((x) => x.id === channel))?.community.id;
	}

	async usableEmoji(conversationId: Id): Promise<EmojiGroup[]> {
		const own = this.communityOfChannel(conversationId);
		const groups = [...this.communities.values()].map((c) => ({
			communityId: c.community.id,
			name: c.community.name,
			own: c.community.id === own,
			sendable: c.community.id === own || !this.noPictures.has(conversationId),
			emoji: [...this.exprOf(c.community.id).emoji]
		}));
		return this.delay(groups.filter((g) => g.emoji.length).sort((a, b) => Number(b.own) - Number(a.own)));
	}

	/** What goes with a text or reaction that has emoji from outside: their pictures, and the ids
	 * of those that cannot be sent here. */
	private picturesFor(conversationId: Id, text: string): { pictures: Record<Id, EmojiPicture>; dropped: Id[] } {
		const own = this.communityOfChannel(conversationId);
		const pictures: Record<Id, EmojiPicture> = {};
		const dropped: Id[] = [];
		for (const [, id] of text.matchAll(/<:[^:<>\s]+:([^:<>\s]+)>/g)) {
			const from = [...this.communities.keys()].find((c) => this.exprOf(c).emoji.some((e) => e.id === id));
			if (!from || from === own) continue;
			if (this.noPictures.has(conversationId)) dropped.push(id);
			else pictures[id] = { id: 'pic-' + id, size: 200, animated: false, digest: 'mock-' + id };
		}
		return { pictures, dropped };
	}

	private exprOf(communityId: Id): Expressions {
		this.community(communityId);
		let e = this.expressions.get(communityId);
		if (!e) {
			// Their names differ, so that the phone tests can tell the communities apart.
			const [emoji, sticker] = SEEDED[communityId] ?? ['party', 'wave'];
			e = {
				emoji: [{ id: this.nextId('e'), name: emoji, animated: false }],
				stickers: [{ id: this.nextId('s'), name: sticker, description: 'A friendly wave', animated: false }]
			};
			this.expressions.set(communityId, e);
		}
		return e;
	}

	// --- community management (a small in-memory stand-in) ----------------------

	async creationCheck(host: string | null): Promise<CreationCheck> {
		return this.delay({ allowed: true, note: '', host: host?.trim() || 'home.example' });
	}

	createCommunityOn(name: string): Promise<Community> {
		return this.createCommunity(name);
	}

	async updateCommunity(communityId: Id, name: string, description: string): Promise<void> {
		const c = this.community(communityId).community;
		c.name = name.trim();
		c.description = description.trim();
		return this.delay(undefined);
	}

	setCommunityIcon(): Promise<void> {
		return this.delay(undefined);
	}

	setCommunityBanner(): Promise<void> {
		return this.delay(undefined);
	}

	async deleteCommunity(communityId: Id): Promise<void> {
		this.communities.delete(communityId);
		this.emit({ type: 'community.removed', communityId, reason: 'deleted' });
		return this.delay(undefined);
	}

	async createCategory(communityId: Id, name: string): Promise<Category> {
		const c = this.community(communityId);
		const cat: Category = { id: `cat-${++this.counter}`, communityId, name: name.trim(), position: c.categories.length };
		c.categories.push(cat);
		return this.delay(cat);
	}

	async renameChannel(id: Id, name: string): Promise<void> {
		for (const c of this.communities.values()) {
			const cat = c.categories.find((x) => x.id === id);
			if (cat) cat.name = name.trim();
			const ch = c.channels.find((x) => x.id === id);
			if (ch) ch.name = name.trim().toLowerCase().replace(/\s+/g, '-');
		}
		return this.delay(undefined);
	}

	async deleteChannel(id: Id): Promise<void> {
		for (const c of this.communities.values()) {
			if (c.channels.some((x) => x.id === id)) {
				c.channels = c.channels.filter((x) => x.id !== id);
				this.emit({ type: 'channel.deleted', communityId: c.community.id, channelId: id });
			}
			if (c.categories.some((x) => x.id === id)) {
				c.categories = c.categories.filter((x) => x.id !== id);
				for (const ch of c.channels) if (ch.categoryId === id) ch.categoryId = null;
			}
		}
		return this.delay(undefined);
	}

	async setChannelLayout(communityId: Id, placements: Placement[]): Promise<void> {
		const c = this.community(communityId);
		for (const p of placements) {
			const cat = c.categories.find((x) => x.id === p.id);
			if (cat) cat.position = p.position;
			const ch = c.channels.find((x) => x.id === p.id);
			if (ch) {
				ch.position = p.position;
				ch.categoryId = p.parent;
			}
		}
		return this.delay(undefined);
	}

	async setVoiceOrder(communityId: Id, ids: Id[]): Promise<void> {
		const c = this.community(communityId);
		for (const ch of c.channels) if (ids.includes(ch.id)) ch.position = ids.indexOf(ch.id);
		return this.delay(undefined);
	}

	private overwrites = new Map<Id, { list: Overwrite[]; inherit: boolean }>();

	async channelPerms(communityId: Id, id: Id): Promise<ChannelPerms> {
		const c = this.community(communityId);
		const ch = c.channels.find((x) => x.id === id);
		const parent = ch ? c.categories.find((x) => x.id === ch.categoryId) : undefined;
		const mine = this.overwrites.get(id) ?? { list: [], inherit: false };
		return this.delay({
			overwrites: mine.list,
			inherit: mine.inherit,
			hasParent: !!parent,
			parentName: parent?.name ?? '',
			parent: parent ? (this.overwrites.get(parent.id)?.list ?? []) : []
		});
	}

	async setChannelPerms(id: Id, patch: { overwrites?: Overwrite[]; inherit?: boolean }): Promise<void> {
		const mine = this.overwrites.get(id) ?? { list: [], inherit: false };
		this.overwrites.set(id, { list: patch.overwrites ?? mine.list, inherit: patch.inherit ?? mine.inherit });
		return this.delay(undefined);
	}

	async roles(communityId: Id): Promise<RoleSet> {
		const c = this.community(communityId);
		return this.delay({
			community: communityId,
			owner: true,
			position: 2147483647,
			permissions: 0xffffffffffffffffn,
			roles: [...c.roles]
				.sort((a, b) => b.position - a.position)
				.map((r) => ({ id: r.id, name: r.name, color: null, position: r.position, permissions: 0n, hoist: r.hoist, mentionable: !!r.mentionable }))
		});
	}

	async createRole(communityId: Id, name: string): Promise<Id> {
		const c = this.community(communityId);
		const role = { id: `role-${++this.counter}`, name, position: c.roles.length, hoist: false };
		c.roles.push(role);
		return this.delay(role.id);
	}

	async saveRole(communityId: Id, role: Id, patch: RolePatch): Promise<void> {
		const r = this.community(communityId).roles.find((x) => x.id === role);
		if (r) Object.assign(r, { name: patch.name, hoist: patch.hoist, mentionable: patch.mentionable });
		return this.delay(undefined);
	}

	async deleteRole(communityId: Id, role: Id): Promise<void> {
		const c = this.community(communityId);
		c.roles = c.roles.filter((x) => x.id !== role);
		return this.delay(undefined);
	}

	async moveRoles(communityId: Id, positions: [Id, number][]): Promise<void> {
		const c = this.community(communityId);
		for (const [id, position] of positions) {
			const r = c.roles.find((x) => x.id === id);
			if (r) r.position = position;
		}
		return this.delay(undefined);
	}

	async setMemberRoles(communityId: Id, user: Id, roles: Id[]): Promise<void> {
		const m = this.community(communityId).members.find((x) => x.userId === user);
		if (m) m.roleIds = roles;
		return this.delay(undefined);
	}

	private reports: ReportItem[] = [];

	async reportMessage(channelId: Id, messageId: Id, reason: string, comment: string): Promise<void> {
		const community = [...this.communities.values()].find((c) => c.channels.some((x) => x.id === channelId))?.community.id ?? '';
		const author = this.messages.get(channelId)?.find((x) => x.id === messageId)?.authorId;
		this.reports.push({ id: `rep-${++this.counter}`, community, channel: channelId, message: messageId, reporter: ME, author, reason, comment, status: 'open', createdAt: Date.now() });
		return this.delay(undefined);
	}

	async auditLog(): Promise<AuditPage> {
		return this.delay({ items: [] });
	}

	async listReports(communityId: Id): Promise<ReportItem[]> {
		return this.delay(this.reports.filter((r) => r.community === communityId && r.status === 'open'));
	}

	async actOnReport(report: ReportItem, action: ReportAction): Promise<void> {
		const r = this.reports.find((x) => x.id === report.id);
		if (r) r.status = action === 'dismiss' ? 'dismissed' : 'resolved';
		if (action === 'deleteMessage' && report.message) await this.deleteMessage(report.channel, report.message);
		return this.delay(undefined);
	}

	moderateMember(_communityId: Id, _user: Id, _action: MemberAction): Promise<void> {
		return this.delay(undefined);
	}

	async setSlowmode(channelId: Id, seconds: number): Promise<void> {
		for (const c of this.communities.values()) {
			const ch = c.channels.find((x) => x.id === channelId);
			if (ch) ch.slowmode = seconds || undefined;
		}
		return this.delay(undefined);
	}

	private rules = new Map<Id, RuleSpec[]>();

	async contentRules(communityId: Id): Promise<RuleSpec[]> {
		return this.delay(this.rules.get(communityId) ?? []);
	}

	async setContentRules(communityId: Id, rules: RuleSpec[]): Promise<void> {
		this.rules.set(communityId, rules);
		return this.delay(undefined);
	}

	private webhooks: WebhookInfo[] = [];

	async listWebhooks(communityId: Id): Promise<WebhookInfo[]> {
		return this.delay(this.webhooks.filter((w) => w.community === communityId));
	}

	async createWebhook(communityId: Id, channelId: Id, name: string): Promise<{ webhook: WebhookInfo; url: string }> {
		const webhook = { id: `wh-${++this.counter}`, community: communityId, channel: channelId, name };
		this.webhooks.push(webhook);
		return this.delay({ webhook, url: `https://mock.example/webhooks/${webhook.id}/secret` });
	}

	async renameWebhook(communityId: Id, id: Id, name: string): Promise<WebhookInfo> {
		const w = this.webhooks.find((x) => x.id === id && x.community === communityId);
		if (!w) throw new Error('No such webhook');
		w.name = name;
		return this.delay({ ...w });
	}

	async deleteWebhook(_communityId: Id, id: Id): Promise<void> {
		this.webhooks = this.webhooks.filter((w) => w.id !== id);
		return this.delay(undefined);
	}

	parseMarkdown(text: string): MdBlock[] {
		// A stand-in for the core's parser: paragraphs, line breaks and custom emoji, no styles.
		const inline = (line: string): MdInline[] =>
			line.split(/(<:[^:<>\s]+:[^:<>\s]+>)/).flatMap((v): MdInline[] => {
				const t = parseToken(v);
				return t ? [{ t: 'emoji', ...t }] : v ? [{ t: 'text', v }] : [];
			});
		return text.split(/\n{2,}/).map((para): MdBlock => ({
			t: 'paragraph',
			c: para.split('\n').flatMap((line, i): MdInline[] => (i ? [{ t: 'br' }, ...inline(line)] : inline(line)))
		}));
	}

	plainText(text: string, names: Record<Id, string>): string {
		// A stand-in for the core: the common styles are stripped, mentions are named.
		return text.replace(/<@([^>\s]+)>/g, (_m, f: string) => '@' + (names[f] ?? f)).replace(/\*\*|__|~~|`/g, '');
	}

	async listExpressions(communityId: Id): Promise<Expressions> {
		return this.delay(this.exprOf(communityId));
	}

	private checkFree(list: { id: Id; name: string }[], name: string, except?: Id) {
		if (list.some((x) => x.name === name && x.id !== except)) throw new Error('That name is already taken.');
	}

	async createEmoji(communityId: Id, name: string, _file: File): Promise<CustomEmoji> {
		const e = this.exprOf(communityId);
		this.checkFree(e.emoji, name);
		const made = { id: this.nextId('e'), name, animated: false };
		e.emoji.push(made);
		return this.delay(made);
	}

	async renameEmoji(communityId: Id, id: Id, name: string): Promise<void> {
		const e = this.exprOf(communityId);
		this.checkFree(e.emoji, name, id);
		const x = e.emoji.find((y) => y.id === id);
		if (!x) throw new Error('No such emoji.');
		x.name = name;
		await this.delay(null);
	}

	async deleteEmoji(communityId: Id, id: Id): Promise<void> {
		const e = this.exprOf(communityId);
		e.emoji = e.emoji.filter((y) => y.id !== id);
		await this.delay(null);
	}

	async createSticker(communityId: Id, name: string, description: string, _file: File): Promise<Sticker> {
		const e = this.exprOf(communityId);
		this.checkFree(e.stickers, name);
		const made = { id: this.nextId('s'), name, description, animated: false };
		e.stickers.push(made);
		return this.delay(made);
	}

	async updateSticker(communityId: Id, id: Id, name: string, description: string): Promise<void> {
		const e = this.exprOf(communityId);
		this.checkFree(e.stickers, name, id);
		const x = e.stickers.find((y) => y.id === id);
		if (!x) throw new Error('No such sticker.');
		Object.assign(x, { name, description });
		await this.delay(null);
	}

	async deleteSticker(communityId: Id, id: Id): Promise<void> {
		const e = this.exprOf(communityId);
		e.stickers = e.stickers.filter((y) => y.id !== id);
		await this.delay(null);
	}

	async createInvite(communityId: Id): Promise<string> {
		this.community(communityId);
		const code = Math.abs(Math.floor(this.rand() * 1e12) + this.counter).toString(36).slice(0, 8);
		this.invites.set(code, communityId);
		return this.delay(code);
	}

	inviteLink(_communityId: Id, code: string): string {
		return `${location.origin}/invite/${code}`;
	}

	async getInvite(code: string, _host?: string | null): Promise<InvitePreview | null> {
		const id = this.invites.get(code) ?? (code === 'demo' ? 'co-cafe' : undefined);
		if (!id) return this.delay(null);
		const c = this.community(id);
		return this.delay({
			code,
			communityId: id,
			communityName: c.community.name,
			memberCount: c.members.length,
			inviterName: this.users.get(c.community.ownerId)?.displayName ?? 'Someone'
		});
	}

	async acceptInvite(code: string, _host?: string | null): Promise<Community> {
		const id = this.invites.get(code) ?? (code === 'demo' ? 'co-cafe' : undefined);
		if (!id) throw new Error('Invite not found');
		return this.delay(this.community(id).community);
	}

	listDirectConversations() {
		const ids = new Set(this.dms.flatMap((d) => d.memberIds));
		const users = [...ids].map((id) => this.users.get(id)!);
		const conversations = [...this.dms]
			.sort((a, b) => b.lastMessageAt - a.lastMessageAt)
			.map((d) => {
				const pid = this.dmPersonas.get(d.id);
				const p = pid ? this.personaList.find((x) => x.pid === pid) : undefined;
				return p ? { ...d, myPersona: p.pid, personas: { [ME]: { pid: p.pid, ...(p.displayName ? { displayName: p.displayName } : {}) } } } : d;
			});
		return this.delay({ conversations, users });
	}

	askAgain(_conversationId: Id, _userId: Id): Promise<void> {
		return this.delay(undefined);
	}

	listDmRequests(): Promise<DmRequest[]> {
		return this.delay([]);
	}

	async acceptDmRequest(): Promise<DirectConversation> {
		throw new Error('No such request.');
	}

	async ignoreDmRequest(): Promise<void> {}

	async blockDmRequest(): Promise<void> {}

	async leaveCommunity(communityId: Id): Promise<void> {
		this.communities.delete(communityId);
		this.emit({ type: 'community.removed', communityId, reason: 'left' });
		return this.delay(undefined);
	}

	private blocks = new Set<Id>();

	async listBlocks(): Promise<Id[]> {
		return this.delay([...this.blocks]);
	}

	async block(userId: Id): Promise<void> {
		this.blocks.add(userId);
		return this.delay(undefined);
	}

	async unblock(userId: Id): Promise<void> {
		this.blocks.delete(userId);
		return this.delay(undefined);
	}

	async otherApprovedDevices(): Promise<number> {
		return this.delay(this.sessions.filter((s) => !s.current).length);
	}

	private privacy: DmPrivacy = { dmFrom: 'nobody', communities: {} };

	async dmPrivacy(): Promise<DmPrivacy> {
		return this.delay({ ...this.privacy });
	}

	async setDmFrom(value: string): Promise<DmPrivacy> {
		this.privacy = { ...this.privacy, dmFrom: value };
		return this.delay({ ...this.privacy });
	}

	async setCommunityDms(communityId: Id, allow: boolean | null): Promise<DmPrivacy> {
		const communities = { ...this.privacy.communities };
		if (allow === null) delete communities[communityId];
		else communities[communityId] = allow;
		this.privacy = { ...this.privacy, communities };
		return this.delay({ ...this.privacy });
	}

	private dmInvites: DmInvite[] = [];

	async createDmInvite(): Promise<DmInvite> {
		const code = `mock${this.dmInvites.length + 1}`;
		const invite = { code, link: `https://mock.example/invite/${code}`, expiresAt: null, uses: 0, maxUses: null };
		this.dmInvites.push(invite);
		return this.delay(invite);
	}

	async listDmInvites(): Promise<DmInvite[]> {
		return this.delay([...this.dmInvites]);
	}

	async revokeDmInvite(code: string): Promise<void> {
		this.dmInvites = this.dmInvites.filter((i) => i.code !== code);
	}

	private receipts: ReceiptSettings = { send: true, overrides: {} };

	async loadReadReceipts(): Promise<ReadReceipt[]> {
		return this.delay([]);
	}

	async receiptSettings(): Promise<ReceiptSettings> {
		return this.delay({ send: this.receipts.send, overrides: { ...this.receipts.overrides } });
	}

	async setReceipts(send: boolean): Promise<void> {
		this.receipts.send = send;
	}

	async setDmReceipts(channelId: Id, send: boolean | null): Promise<void> {
		if (send === null) delete this.receipts.overrides[channelId];
		else this.receipts.overrides[channelId] = send;
	}

	private notif: NotifSettings = { communities: {}, channels: {} };

	async loadNotificationSettings(): Promise<NotifSettings> {
		return this.delay(structuredClone(this.notif));
	}

	async setNotifications(scope: 'community' | 'channel', id: Id, update: { level?: 'all' | 'mentions' | 'none' | null; muted_until?: number | null }) {
		const map = scope === 'community' ? this.notif.communities : this.notif.channels;
		const old = map[id] ?? { level: null, mutedUntil: null };
		const next = { level: update.level === undefined ? old.level : update.level, mutedUntil: update.muted_until === undefined ? old.mutedUntil : update.muted_until };
		if (next.level === null && next.mutedUntil === null) delete map[id];
		else map[id] = next;
		return this.delay(next);
	}

	/** The push subscriptions registered at the (mock) server. */
	pushSubs: { id: string; endpoint: string }[] = [];

	/** The mock account also has a community on a second server. */
	async pushTargets(): Promise<PushTarget[]> {
		return this.delay([{ host: 'b.mock.test', anchor: 'mock-b' }]);
	}

	async pushVapidKey(_anchor?: string): Promise<Uint8Array> {
		// A well-formed uncompressed P-256 point; the mock never pushes.
		return this.delay(Uint8Array.from([4, ...Array.from({ length: 64 }, (_, i) => i + 1)]));
	}

	async pushRegister(sub: { endpoint: string }, _anchor?: string): Promise<{ id: string }> {
		this.pushSubs = this.pushSubs.filter((s) => s.endpoint !== sub.endpoint);
		const reg = { id: `push${this.pushSubs.length + 1}`, endpoint: sub.endpoint };
		this.pushSubs.push(reg);
		return this.delay({ id: reg.id });
	}

	async pushList(): Promise<{ id: string; endpoint: string }[]> {
		return this.delay(structuredClone(this.pushSubs));
	}

	async pushRemove(id: string): Promise<void> {
		this.pushSubs = this.pushSubs.filter((s) => s.id !== id);
		await this.delay(null);
	}

	private rail: RailEntry[] = [];
	private pinnedChannels: Record<Id, Id[]> = {};

	async loadRail(): Promise<RailEntry[]> {
		return this.delay(structuredClone(this.rail));
	}

	async saveRail(entries: RailEntry[]): Promise<void> {
		this.rail = structuredClone(entries);
	}

	async loadPinnedChannels(): Promise<Record<Id, Id[]>> {
		return this.delay(structuredClone(this.pinnedChannels));
	}

	async savePinnedChannels(communityId: Id, channels: Id[]): Promise<void> {
		this.pinnedChannels[communityId] = [...channels];
	}

	async acceptDmInvite(): Promise<DirectConversation> {
		throw new Error('No such invite.');
	}

	async sendFirstMessage(to: Id, content: string, persona: string | null = null): Promise<DirectConversation> {
		const dm: DirectConversation = { id: this.nextId('dm-'), kind: 'dm', memberIds: [ME, to], lastMessageAt: Date.now() };
		if (persona) this.dmPersonas.set(dm.id, persona);
		this.dms.push(dm);
		this.messages.set(dm.id, []);
		this.emit({ type: 'conversation.created', conversation: dm });
		await this.sendMessage(dm.id, { content, nonce: 'first' });
		return this.delay((await this.listDirectConversations()).conversations.find((d) => d.id === dm.id) ?? dm);
	}

	async lookupAccount(userId: Id): Promise<Lookup> {
		return this.delay(this.users.has(userId) ? 'found' : 'missing');
	}

	async openDirectConversation(userIds: Id[], name?: string): Promise<DirectConversation> {
		const members = [ME, ...userIds.filter((u) => u !== ME)];
		const existing = this.dms.find(
			(d) => d.memberIds.length === members.length && members.every((m) => d.memberIds.includes(m))
		);
		if (existing) return this.delay(existing);
		// Someone new: a draft until the first message.
		if (members.length === 2) return this.delay(draftOf(ME, members[1], Date.now()));
		const dm: DirectConversation = {
			id: this.nextId('dm-'),
			kind: members.length > 2 ? 'group' : 'dm',
			...(name?.trim() ? { name: name.trim() } : {}),
			memberIds: members,
			lastMessageAt: Date.now()
		};
		this.dms.push(dm);
		this.messages.set(dm.id, []);
		this.emit({ type: 'conversation.created', conversation: dm });
		return this.delay(dm);
	}

	getMessages(conversationId: Id, opts: { before?: Id; around?: Id; limit: number }): Promise<MessagePage> {
		const all = this.messages.get(conversationId) ?? [];
		if (opts.around) {
			const at = all.findIndex((m) => m.id === opts.around);
			const start = Math.max(0, at - Math.floor(opts.limit / 2));
			const stop = Math.min(all.length, start + opts.limit);
			return this.delay({ messages: all.slice(start, stop), hasMore: start > 0, hasMoreAfter: stop < all.length });
		}
		const end = opts.before ? all.findIndex((m) => m.id === opts.before) : all.length;
		const stop = end < 0 ? all.length : end;
		const start = Math.max(0, stop - opts.limit);
		return this.delay({ messages: all.slice(start, stop), hasMore: start > 0 });
	}

	async sendMessage(conversationId: Id, message: NewMessage): Promise<Message> {
		await this.delay(null);
		const { pictures, dropped } = this.picturesFor(conversationId, message.content);
		const m = this.append(conversationId, ME, message.content, {
			replyTo: message.replyTo,
			attachments: message.attachments ?? [],
			nonce: message.nonce,
			...(message.sticker ? { sticker: message.sticker } : {}),
			...(Object.keys(pictures).length ? { emojiPictures: pictures } : {})
		});
		this.emit({ type: 'message.created', message: structuredClone(m) });
		return structuredClone({ ...m, ...(dropped.length ? { droppedPictures: dropped } : {}) });
	}

	async editMessage(conversationId: Id, messageId: Id, content: string): Promise<Id[]> {
		const m = this.find(conversationId, messageId);
		const { pictures, dropped } = this.picturesFor(conversationId, content);
		m.content = content;
		m.editedAt = Date.now();
		m.emojiPictures = pictures;
		this.emit({ type: 'message.updated', message: structuredClone(m) });
		return this.delay(dropped);
	}

	async deleteMessage(conversationId: Id, messageId: Id): Promise<void> {
		const list = this.messages.get(conversationId) ?? [];
		this.messages.set(conversationId, list.filter((m) => m.id !== messageId));
		this.pins.set(conversationId, (this.pins.get(conversationId) ?? []).filter((p) => p !== messageId));
		this.emit({ type: 'message.deleted', conversationId, messageId });
		await this.delay(null);
	}

	async setReaction(conversationId: Id, messageId: Id, emoji: string, on: boolean, tag?: string): Promise<Id[]> {
		const m = this.find(conversationId, messageId);
		const there = tag ? m.reactions.find((r) => reactionKey(r) === tag) : chosenReaction(m.reactions, emoji, ME);
		let dropped: Id[] = [];
		if ((!!there && there.userIds.includes(ME)) !== on) {
			m.reactions = toggleReaction(m.reactions, emoji, ME, there?.tag);
			if (on && !there) {
				const sent = this.picturesFor(conversationId, emoji);
				const pictures = Object.values(sent.pictures);
				dropped = sent.dropped;
				m.reactions = m.reactions.map((r) => (r.emoji === emoji && !r.tag ? { ...r, tag: 't-' + emoji, ...(pictures.length ? { pictures } : {}) } : r));
			}
		}
		this.emit({ type: 'message.updated', message: structuredClone(m) });
		return this.delay(dropped);
	}

	async reactionUsers(conversationId: Id, messageId: Id, tag: string): Promise<Id[]> {
		const r = this.find(conversationId, messageId).reactions.find((x) => reactionKey(x) === tag);
		return this.delay(r ? [...r.userIds] : []);
	}

	/** What was uploaded, so that a picture sent here can be looked at. */
	private uploads = new Map<Id, Blob>();

	fileLimit(_conversationId: Id): FileLimit {
		return DEFAULT_FILE_LIMIT;
	}

	async uploadAttachment(_conversationId: Id, file: File): Promise<Attachment> {
		// What a client that is not ours may do: two files under one id.
		const id = file.name.startsWith('same-id-') ? 'a-same' : this.nextId('a');
		this.uploads.set(id, file);
		return this.delay({ id, name: file.name, size: file.size, mime: file.type || 'application/octet-stream' });
	}

	async downloadAttachment(_conversationId: Id, attachment: Attachment): Promise<Blob> {
		return this.delay(this.uploads.get(attachment.id) ?? new Blob([attachment.name], { type: attachment.mime }));
	}

	async held(): Promise<Held | null> {
		return null;
	}

	async requestTexts(): Promise<RequestText[]> {
		return [];
	}

	async participantChanges(): Promise<ParticipantChange[]> {
		return [];
	}

	/** Pinned message ids per conversation, newest pin first. */
	private pins = new Map<Id, Id[]>();

	async listPins(conversationId: Id): Promise<Pin[]> {
		const list = this.messages.get(conversationId) ?? [];
		const pins = (this.pins.get(conversationId) ?? []).flatMap((id) => {
			const message = list.find((m) => m.id === id);
			return message ? [{ message: structuredClone(message), pinnedBy: ME, pinnedAt: message.createdAt }] : [];
		});
		return this.delay(pins);
	}

	async setPinned(conversationId: Id, messageId: Id, pinned: boolean): Promise<void> {
		const ids = (this.pins.get(conversationId) ?? []).filter((p) => p !== messageId);
		this.pins.set(conversationId, pinned ? [messageId, ...ids] : ids);
		await this.delay(null);
	}

	async loadPicture(ref: PictureRef): Promise<Blob | null> {
		// An emoji: its initial on a colour. Of a message, only what came with it or is from there.
		if ('expression' in ref) return emojiPicture(ref.expression);
		if ('emoji' in ref) {
			const own = this.communityOfChannel(ref.conversation);
			const known = !!own && this.exprOf(own).emoji.some((e) => e.id === ref.emoji);
			return known || ref.pictures?.some((p) => p.digest.startsWith('mock-')) ? emojiPicture(ref.emoji) : null;
		}
		// The first community has a picture, the others their letters.
		if ('community' in ref && 'kind' in ref && ref.kind === 'icon' && ref.community === (await this.listCommunities())[0]?.id) {
			return new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#2b6f8f"/><path d="M8 48 26 22l12 16 8-10 10 20z" fill="#fff"/></svg>'], { type: 'image/svg+xml' });
		}
		// One person has a banner and an avatar, to see the profile page and the avatars with pictures.
		if (!('user' in ref) || this.trust.get(ref.user) === 'invalid') return null;
		const chosen = ref.image ?? (ref.user === ME ? this.own.fields[ref.kind ?? 'avatar'] : '');
		if (ref.user === ME && chosen) return this.uploadedPictures.get(chosen) ?? mockPicture(ref.kind);
		if (ref.user !== PICTURED) return null;
		return mockPicture(ref.kind);
	}

	async listCommands(_communityId: Id): Promise<BotCommand[]> {
		return [];
	}

	/** The commands sent as commands, for tests. */
	commandsSent: { conversationId: Id; command: CommandUse }[] = [];

	async sendCommand(conversationId: Id, command: CommandUse): Promise<void> {
		this.commandsSent.push({ conversationId, command });
		await this.delay(null);
	}

	// --- personas, bots, the administration, moving the account (in memory)
	private personaList: PersonaInfo[] = [];
	private communityPersonas = new Map<Id, string>();
	private dmPersonas = new Map<Id, string>();
	private botList: BotInfo[] = [];
	private adminUserList: AdminUser[] = [
		{ id: 'u1', username: 'you', name: 'You', email: 'you@example.org', isAdmin: false, adminByConfig: false, disabled: false },
		{ id: 'u2', username: 'bob', name: 'Bob', email: '', isAdmin: false, adminByConfig: false, disabled: false },
		{ id: 'u3', username: 'ada', name: 'Ada Lindqvist', email: '', isAdmin: false, adminByConfig: false, disabled: false }
	];
	private signupList: SignupLinkInfo[] = [];
	private settings: AdminSettings = { signups: true, emailLoginCodes: false, smtpConfigured: false, localCreation: 'everyone', foreignCreation: 'nobody', foreignAllow: '' };

	/** How often the certificates were renewed, for tests. */
	renewed = 0;

	async renewPersonas(): Promise<void> {
		this.renewed++;
		await this.delay(null);
	}

	async personas(): Promise<PersonaInfo[]> {
		return this.delay(structuredClone(this.personaList));
	}

	async createPersona(pid: string, displayName: string): Promise<string> {
		if (this.personaList.some((p) => p.pid === pid)) throw new Error('That ID is taken.');
		this.personaList.push({ pid, ...(displayName ? { displayName } : {}) });
		return this.delay(`secret-${pid}`);
	}

	async deletePersona(pid: string): Promise<void> {
		this.personaList = this.personaList.filter((p) => p.pid !== pid);
		// The places that show it show the account again.
		for (const m of [this.communityPersonas, this.dmPersonas]) for (const [k, v] of m) if (v === pid) m.delete(k);
		await this.delay(null);
	}

	async editPersona(pid: string, displayName: string, bio: string): Promise<void> {
		this.personaList = this.personaList.map((p) => (p.pid === pid ? { pid, ...(displayName ? { displayName } : {}), ...(bio ? { bio } : {}) } : p));
		await this.delay(null);
	}

	async setPersonaPicture(_pid: string, _banner: boolean, _file: File): Promise<void> {
		await this.delay(null);
	}

	async setCommunityPersona(communityId: Id, pid: string | null): Promise<void> {
		if (pid) this.communityPersonas.set(communityId, pid);
		else this.communityPersonas.delete(communityId);
		await this.delay(null);
	}

	async setDmPersona(conversationId: Id, pid: string | null): Promise<void> {
		if (pid) this.dmPersonas.set(conversationId, pid);
		else this.dmPersonas.delete(conversationId);
		await this.delay(null);
	}

	async joinInviteAs(code: string, persona: string | null, host?: string | null): Promise<Community> {
		const c = await this.acceptInvite(code, host);
		if (persona) this.communityPersonas.set(c.id, persona);
		return c;
	}

	async createCommunityAs(name: string, _host: string | null, persona: string | null): Promise<Community> {
		const c = await this.createCommunity(name);
		if (persona) this.communityPersonas.set(c.id, persona);
		return c;
	}

	async openDirectConversationAs(userIds: Id[], persona: string | null, name?: string): Promise<DirectConversation> {
		const dm = await this.openDirectConversation(userIds, name);
		return persona ? { ...dm, myPersona: persona } : dm;
	}

	async bots(): Promise<BotInfo[]> {
		return this.delay(structuredClone(this.botList));
	}

	async createBot(username: string, name: string): Promise<BotCreated> {
		const bot: BotInfo = { id: `bot-${this.botList.length + 1}`, username, fid: `${username}@mock.example`, name: name || username, keys: [{ id: 'k1', name: 'Key 1', hint: 'ab12' }] };
		this.botList.push(bot);
		return this.delay({ bot: structuredClone(bot), secret: 'bsat_mock_secret' });
	}

	async deleteBot(id: Id): Promise<void> {
		this.botList = this.botList.filter((b) => b.id !== id);
		await this.delay(null);
	}

	async addBotKey(id: Id, name: string): Promise<KeyCreated> {
		const bot = this.botList.find((b) => b.id === id);
		if (!bot) throw new Error('There is no such bot.');
		const key = { id: `k${bot.keys.length + 1}`, name, hint: 'cd34' };
		bot.keys.push(key);
		return this.delay({ key, secret: 'bsat_mock_key' });
	}

	async deleteBotKey(id: Id, key: Id): Promise<void> {
		const bot = this.botList.find((b) => b.id === id);
		if (bot) bot.keys = bot.keys.filter((k) => k.id !== key);
		await this.delay(null);
	}

	async adminUsers(search: string): Promise<AdminUser[]> {
		const q = search.trim().toLowerCase();
		return this.delay(this.adminUserList.filter((u) => !q || u.username.includes(q) || u.name.toLowerCase().includes(q)));
	}

	async adminUser(id: Id): Promise<AdminUserDetail> {
		const user = this.adminUserList.find((u) => u.id === id);
		if (!user) throw new Error('There is no such user.');
		return this.delay({ user, passkeys: [], sessions: [{ id: 's1', device: 'Mock device', lastActive: Date.now() }] });
	}

	async adminCreateUser(username: string, email: string, name: string): Promise<AdminUser> {
		const user: AdminUser = { id: `u${this.adminUserList.length + 1}`, username, name, email, isAdmin: false, adminByConfig: false, disabled: false };
		this.adminUserList.push(user);
		return this.delay(user);
	}

	private async patchUser(id: Id, patch: Partial<AdminUser>): Promise<AdminUser> {
		const user = this.adminUserList.find((u) => u.id === id);
		if (!user) throw new Error('There is no such user.');
		Object.assign(user, patch);
		return this.delay({ ...user });
	}

	adminUpdateUser(id: Id, name: string, email: string): Promise<AdminUser> {
		return this.patchUser(id, { name, email });
	}

	adminSetDisabled(id: Id, disabled: boolean): Promise<AdminUser> {
		return this.patchUser(id, { disabled });
	}

	adminSetAdmin(id: Id, isAdmin: boolean): Promise<AdminUser> {
		return this.patchUser(id, { isAdmin });
	}

	async adminDeleteUser(id: Id): Promise<void> {
		this.adminUserList = this.adminUserList.filter((u) => u.id !== id);
		await this.delay(null);
	}

	async adminLoginLink(id: Id): Promise<AccessLink> {
		return this.delay({ url: `https://id.example/lc/admin-${id}`, code: `admin-${id}`, expiresAt: Date.now() + 60 * 60_000 });
	}

	async adminRemovePasskey(_id: Id, _passkey: Id): Promise<void> {
		await this.delay(null);
	}

	async adminRevokeSessions(_id: Id, _session: Id | null): Promise<void> {
		await this.delay(null);
	}

	async adminSignupLinks(): Promise<SignupLinkInfo[]> {
		return this.delay(structuredClone(this.signupList));
	}

	async adminCreateSignupLink(hours: number, uses: number): Promise<SignupLinkInfo> {
		const link = { id: `l${this.signupList.length + 1}`, url: `https://id.example/st/${this.signupList.length + 1}`, expires: `in ${hours} h`, usesLeft: uses };
		this.signupList.push(link);
		return this.delay(link);
	}

	async adminDeleteSignupLink(id: Id): Promise<void> {
		this.signupList = this.signupList.filter((l) => l.id !== id);
		await this.delay(null);
	}

	async adminSettings(): Promise<AdminSettings> {
		return this.delay({ ...this.settings });
	}

	async adminSetSettings(settings: AdminSettings): Promise<AdminSettings> {
		this.settings = { ...settings };
		return this.delay({ ...settings });
	}

	/** Other servers: one the configuration blocks, one an administrator blocked with what is under it. */
	private serverList: ServerInfo[] = [
		{ domain: 'spam.example', people: 12, members: 0, reports: 5, lastSeen: Date.now() - 3 * 86_400_000, blocked: 'admin', subdomains: true, coveredBy: 'spam.example', note: 'Advertising', by: 'mira@harmony.example', at: Date.now() - 2 * 86_400_000 },
		{ domain: 'elsewhere.example', people: 2, members: 2, reports: 2, lastSeen: Date.now() - 5 * 3_600_000, blocked: 'no' },
		{ domain: 'chat.example.net', people: 2, members: 2, reports: 0, lastSeen: Date.now() - 60_000, blocked: 'no' },
		{ domain: 'cdn.spam.example', people: 1, members: 0, reports: 0, blocked: 'admin', subdomains: true, coveredBy: 'spam.example' },
		{ domain: 'bad.example', people: 0, members: 0, reports: 0, blocked: 'config' }
	];

	async adminServers(search: string, page: number): Promise<ServerList> {
		const q = search.trim().toLowerCase();
		const found = this.serverList.filter((s) => s.domain.includes(q)).sort((a, b) => b.reports - a.reports || b.people - a.people);
		const pages = Math.max(1, Math.ceil(found.length / 20));
		return this.delay(structuredClone({ servers: found.slice((page - 1) * 20, page * 20), total: found.length, page, pages }));
	}

	async adminBlockServer(domain: string, subdomains: boolean, note: string): Promise<ServerInfo> {
		const name = domain.split(':')[0];
		if (name === 'harmony.example') throw new Error('This server cannot block itself.');
		let server = this.serverList.find((s) => s.domain === name);
		if (!server) this.serverList.push((server = { domain: name, people: 0, members: 0, reports: 0, blocked: 'no' }));
		const block = { blocked: 'admin' as const, subdomains, coveredBy: name, ...(note ? { note } : {}), by: 'mira@harmony.example', at: Date.now() };
		Object.assign(server, block);
		if (subdomains) for (const s of this.serverList) if (s.blocked === 'no' && s.domain.endsWith(`.${name}`)) Object.assign(s, block);
		return this.delay({ ...server });
	}

	async adminUnblockServer(domain: string): Promise<void> {
		if (!this.serverList.some((s) => s.blocked === 'admin' && s.coveredBy === domain)) throw new Error('That server is not blocked.');
		this.serverList = this.serverList
			.map((s): ServerInfo => (s.coveredBy === domain ? { domain: s.domain, people: s.people, members: s.members, reports: s.reports, ...(s.lastSeen ? { lastSeen: s.lastSeen } : {}), blocked: 'no' } : s))
			// One that was never seen was only listed for its block.
			.filter((s) => s.blocked !== 'no' || s.people > 0 || !!s.lastSeen);
		await this.delay(null);
	}

	/** The administrator's inbox: a few of each kind, one of them closed. */
	private inbox: OperatorReportDetail[] = (() => {
		const ago = (hours: number) => Date.now() - hours * 3_600_000;
		const report = (id: string, kind: OperatorReport['kind'], hours: number, rest: Partial<OperatorReportDetail>): OperatorReportDetail => ({
			id, kind, created: ago(hours), reporter: 'bo@harmony.example', status: 'open', messages: [], sealed: false, ...rest
		});
		const said = (author: string, hours: number, text: string, attachments = 0) => ({ messages: [{ author, at: ago(hours), text, attachments }] });
		return [
			report('or-1', 'message', 1, { reason: 'spam', author: 'gus@elsewhere.example', domain: 'elsewhere.example', community: { id: 'co-cafe', name: 'Fediverse Café' }, comment: 'He posts this in every channel.', ...said('gus@elsewhere.example', 2, 'Free prizes for everyone, sign in with your passkey at https://prizes-for-you.example/claim', 1) }),
			report('or-2', 'message', 5, { reason: 'harassment', author: 'ada@harmony.example', domain: 'harmony.example', community: { id: 'co-hw', name: 'Open Hardware Club' }, reporter: 'fay@harmony.example', ...said('ada@harmony.example', 6, 'Nobody wants you here. Leave.') }),
			report('or-3', 'request', 9, { author: 'eli@chat.example.net', domain: 'chat.example.net', sealed: true }),
			report('or-4', 'server', 26, { reason: 'spam', domain: 'elsewhere.example', comment: 'Many new accounts from there send the same advertisement.' }),
			report('or-5', 'message', 80, { reason: 'other', author: 'hana@elsewhere.example', domain: 'elsewhere.example', status: 'dismissed', by: 'mira@harmony.example', at: ago(70), ...said('hana@elsewhere.example', 81, 'Meet me at the workshop.') })
		];
	})();

	async adminReports(status: 'open' | 'closed', page: number): Promise<OperatorReportList> {
		const found = this.inbox.filter((r) => (r.status === 'open') === (status === 'open')).sort((a, b) => b.created - a.created);
		const reports = found.slice((page - 1) * 20, page * 20).map(({ comment: _c, note: _n, by: _b, at: _a, messages: _m, sealed: _s, ...r }) => r);
		return this.delay(structuredClone({ reports, total: found.length, open: this.inbox.filter((r) => r.status === 'open').length, page, pages: Math.max(1, Math.ceil(found.length / 20)) }));
	}

	private inboxReport(kind: OperatorReport['kind'], id: string): OperatorReportDetail {
		const report = this.inbox.find((r) => r.kind === kind && r.id === id);
		if (!report) throw new Error('That report is gone.');
		return report;
	}

	async adminReport(kind: OperatorReport['kind'], id: string): Promise<OperatorReportDetail> {
		return this.delay(structuredClone(this.inboxReport(kind, id)));
	}

	async adminSetReportStatus(kind: OperatorReport['kind'], id: string, status: OperatorReport['status']): Promise<OperatorReportDetail> {
		const report = this.inboxReport(kind, id);
		report.status = status;
		report.by = 'mira@harmony.example';
		report.at = Date.now();
		return this.delay(structuredClone(report));
	}

	private communityList: AdminCommunity[] | null = null;

	/** The mock's own communities and two more, one of them closed. */
	private adminCommunityList(): AdminCommunity[] {
		const day = 86_400_000;
		return (this.communityList ??= [
			...[...this.communities.values()].map((c, i) => ({
				id: c.community.id,
				name: c.community.name,
				owner: USERS.find((u) => u.id === c.community.ownerId)?.handle ?? c.community.ownerId,
				members: c.members.length,
				reports: this.inbox.filter((r) => r.community?.id === c.community.id).length,
				created: Date.now() - (100 - i) * day
			})),
			{ id: 'co-prizes', name: 'Free Prizes and Giveaways Every Single Day', owner: 'winner@spam.example', members: 41, reports: 7, created: Date.now() - 4 * day },
			{ id: 'co-old', name: 'Coin Doubling', owner: 'rich@elsewhere.example', members: 3, reports: 2, created: Date.now() - 20 * day, closed: { by: 'mira@harmony.example', at: Date.now() - day, note: 'Fraud' } },
			{ id: 'co-empty', name: 'Left Behind', owner: '', members: 0, reports: 1, created: Date.now() - 30 * day, closed: { by: 'mira@harmony.example', at: Date.now() - 3 * day } }
		]);
	}

	async adminCommunities(search: string, page: number): Promise<AdminCommunityList> {
		const q = search.trim().toLowerCase();
		const found = this.adminCommunityList().filter((c) => c.name.toLowerCase().includes(q)).sort((a, b) => b.reports - a.reports || b.members - a.members);
		return this.delay(structuredClone({ communities: found.slice((page - 1) * 20, page * 20), total: found.length, page, pages: Math.max(1, Math.ceil(found.length / 20)) }));
	}

	private adminCommunity(id: Id): AdminCommunity {
		const community = this.adminCommunityList().find((c) => c.id === id);
		if (!community) throw new Error('That community is gone.');
		return community;
	}

	async adminCloseCommunity(id: Id, note: string): Promise<AdminCommunity> {
		const community = this.adminCommunity(id);
		community.closed = { by: 'mira@harmony.example', at: Date.now(), ...(note.trim() ? { note: note.trim() } : {}) };
		return this.delay(structuredClone(community));
	}

	async adminOpenCommunity(id: Id): Promise<void> {
		const community = this.adminCommunity(id);
		if (!community.owner) throw new Error('Nobody is left in it.');
		delete community.closed;
		await this.delay(null);
	}

	async adminDeleteCommunity(id: Id): Promise<void> {
		if (!this.adminCommunity(id).closed) throw new Error('Close it first.');
		this.communityList = this.adminCommunityList().filter((c) => c.id !== id);
		await this.delay(null);
	}

	async reportServer(domain: string, reason: string, comment: string): Promise<void> {
		const name = domain.split(':')[0];
		this.inbox.push({ id: `or-${++this.counter}`, kind: 'server', reason, created: Date.now(), reporter: 'mira@harmony.example', domain: name, status: 'open', messages: [], sealed: false, ...(comment ? { comment } : {}) });
		const server = this.serverList.find((s) => s.domain === name);
		if (server) server.reports++;
		await this.delay(undefined);
	}

	private policies = new Map<Id, FederationPolicy>();

	async federationPolicy(communityId: Id): Promise<FederationPolicy> {
		return this.delay(structuredClone(this.policies.get(communityId) ?? { mode: 'open' as const, domains: [] }));
	}

	async setFederationPolicy(communityId: Id, policy: FederationPolicy): Promise<void> {
		this.community(communityId);
		this.policies.set(communityId, structuredClone(policy));
		await this.delay(null);
	}

	async adminLoginLinks(): Promise<AdminLinkInfo[]> {
		return this.delay([]);
	}

	async startAccountMove(_newAccount: string): Promise<{ active: boolean; archive: { name: string; blob: Blob } }> {
		return { archive: await this.exportMyData(), active: false };
	}

	async finishAccountMove(_oldAccount: string): Promise<{ active: boolean }> {
		return this.delay({ active: true });
	}

	async bringCommunities(oldAccount: string): Promise<Brought> {
		return this.delay({ moved: 3, failed: [oldAccount.split('@')[1]], refused: 0, restart: false });
	}

	async finishMoveLink(newAccount: string): Promise<string | null> {
		const old = this.users.get(ME)!.handle;
		const query = new URLSearchParams({ 'finish-move': old, as: newAccount });
		return this.delay(`https://chat.${newAccount.split('@')[1]}/settings?${query}`);
	}

	async focus(_communityId: Id | null): Promise<void> {
		// Presence is already known to the mock.
	}

	async sendTyping(): Promise<void> {
		// Nothing to do: there is nobody else on the mock server.
	}

	async setPresence(presence: Presence): Promise<void> {
		this.users.get(ME)!.presence = presence;
		this.emit({ type: 'presence', userId: ME, presence });
	}

	getReadStates(): Promise<ReadState[]> {
		return this.delay([...this.readStates.values()]);
	}

	async threads(channelId: Id, before?: number): Promise<ThreadInfo[]> {
		const all = [...(this.threadsOf.get(channelId) ?? [])].sort((a, b) => b.lastActivity - a.lastActivity);
		return this.delay(structuredClone(all.filter((t) => before === undefined || t.lastActivity < before).slice(0, 50)));
	}

	async startThread(channelId: Id, messageId: Id, name: string): Promise<ThreadInfo> {
		return this.delay(structuredClone(this.addThread(channelId, name, messageId)));
	}

	async createForumPost(channelId: Id, title: string, message: NewMessage): Promise<ThreadInfo> {
		const t = this.addThread(channelId, title);
		const m = this.append(t.id, ME, message.content, { attachments: message.attachments ?? [] });
		this.emit({ type: 'message.created', message: structuredClone(m) });
		return this.delay(structuredClone(t));
	}

	async updateThread(channelId: Id, threadId: Id, edit: ThreadEdit): Promise<ThreadInfo> {
		const t = this.threadById(threadId);
		if (!t || t.channelId !== channelId) throw new Error('Unknown thread');
		Object.assign(t, edit);
		this.emit({ type: 'thread.changed', thread: structuredClone(t) });
		return this.delay(structuredClone(t));
	}

	async deleteThread(channelId: Id, threadId: Id): Promise<void> {
		this.threadsOf.set(channelId, (this.threadsOf.get(channelId) ?? []).filter((t) => t.id !== threadId));
		this.messages.delete(threadId);
		this.emit({ type: 'thread.removed', channelId, threadId });
		await this.delay(null);
	}

	async markRead(conversationId: Id, messageId: Id): Promise<void> {
		const thread = this.threadById(conversationId);
		if (thread) {
			thread.lastRead = messageId;
			thread.mentionCount = 0;
			return;
		}
		this.readStates.set(conversationId, { conversationId, lastReadId: messageId, unread: 0, mentions: 0 });
	}

	listSessions(): Promise<Session[]> {
		return this.delay(this.sessions);
	}

	private drop(sessions: Id[]) {
		this.sessions = this.sessions.filter((s) => !s.sessionId || !sessions.includes(s.sessionId));
		this.approvals = this.approvals.filter((a) => !sessions.includes(a.sessionId));
		if (this.outcome.key === 'pending') {
			this.pending.push(...sessions);
			this.emit({ type: 'signouts.pending', sessions: [...this.pending] });
		}
	}

	async signOutDevice(session: Session): Promise<KeyRemoval> {
		const s = this.sessions.find((x) => x.id === session.id);
		if (!s) throw new Error('Unknown session');
		if (s.current) throw new Error('Cannot sign out the current session; use Sign out instead');
		this.drop(s.sessionId ? [s.sessionId] : []);
		return this.delay(this.outcome.key);
	}

	async signOutOthers(): Promise<{ count: number; key: KeyRemoval }> {
		const others = this.sessions.filter((s) => !s.current);
		this.drop(others.map((s) => s.sessionId!));
		return this.delay({ count: others.length, key: this.outcome.key });
	}

	pendingSignOuts(): Promise<Id[]> {
		return this.delay(this.pending);
	}

	approvedThrough(sessions: Id[]): Promise<ApprovedDevice[]> {
		const found = this.approvals.filter((a) => sessions.includes(a.through) && !sessions.includes(a.sessionId));
		return this.delay(
			found.map((a) => ({ sessionId: a.sessionId, approvedAt: a.approvedAt, byBackup: false, current: false }))
		);
	}

	async reportLost(lost: Id[], keep: Id[]): Promise<LostReport> {
		const through = (await this.approvedThrough(lost)).map((d) => d.sessionId).filter((id) => !keep.includes(id));
		const sessions = [...lost, ...through];
		this.drop(sessions);
		let backup: LostBackup = this.outcome.backup ?? 'none';
		if (!this.outcome.backup && this.backup.length > 0) {
			backup = 'needs_new_way';
			this.freeze();
		}
		return this.delay({ key: this.outcome.key, sessions, backup });
	}

	/** The backup in use becomes an old one, and a new way to open the next is needed. */
	private freeze() {
		if (this.backup.length > 0) {
			this.oldBackups.push({
				id: this.nextId('vault'),
				frozenAt: Date.now(),
				records: 12,
				hasRecoveryCode: this.backup.some((w) => w.kind === 'recoveryCode'),
				hasPasskey: this.backup.some((w) => w.kind === 'passkey'),
				finished: false,
				goesAt: null,
				read: 'read'
			});
			this.oldWrappers.push(...this.backup);
			this.backup = [];
		}
		this.backupFlags.needsNewWay = true;
		this.backupChanged();
	}

	async replaceBackupKey(): Promise<LostBackup> {
		this.backupFlags.waitsForKey = false;
		this.freeze();
		return this.delay('needs_new_way' as LostBackup);
	}

	takesRevocations(): Promise<boolean> {
		return this.delay(this.revocations);
	}

	async remakeBackup(): Promise<string> {
		await this.deleteBackup();
		return this.createRecoveryCode();
	}

	oldBackupWrappers(): Promise<BackupWrapper[]> {
		return this.delay(this.oldWrappers);
	}

	private tabListener: (elsewhere: boolean) => void = () => {};

	watchTab(listener: (elsewhere: boolean) => void): void {
		this.tabListener = listener;
	}

	useHere(): void {
		this.tabListener(false);
	}

	cancelUse(): void {}

	watchTake(): void {}

	private stuckListener: (trace: StuckTrace) => boolean = () => false;

	watchStuck(listener: (trace: StuckTrace) => boolean): void {
		this.stuckListener = listener;
	}

	/** For the tests: the client stops. */
	simulateStuck(trace: StuckTrace): boolean {
		return this.stuckListener(trace);
	}

	reload(): void {
		location.reload();
	}

	onUnsent(): void {}

	/** For the tests: another tab has the client. */
	simulateOtherTab(): void {
		this.tabListener(true);
	}

	signedOutBy(): Promise<SignedOutBy | null> {
		return this.delay(this.signedOut);
	}

	// --- states for the tests and the preview (`window.__app.backend` in the mock build) ---

	/** The host no longer lets this account send pictures in the conversation. */
	mockNoPictures(conversationId: Id, none = true) {
		if (none) this.noPictures.add(conversationId);
		else this.noPictures.delete(conversationId);
	}

	/** A message and a reaction with an emoji of a community this account is not in. */
	mockForeignEmoji(conversationId: Id): Message {
		const author = this.dms.find((d) => d.id === conversationId)?.memberIds.find((u) => u !== ME) ?? 'u-bo';
		const picture = { id: 'pic-e-far', size: 200, animated: false, digest: 'mock-e-far' };
		const m = this.append(conversationId, author, 'look <:bongo:e-far>', {
			emojiPictures: { 'e-far': picture },
			reactions: [{ emoji: '<:bongo:e-far>', tag: 't-bongo', userIds: [author], pictures: [picture] }]
		});
		this.emit({ type: 'message.created', message: structuredClone(m) });
		return structuredClone(m);
	}

	/** Another device signs this one out; the sentence about who follows the end of the session.
	 * Without `by`, the session just ends. */
	mockSignedOut(by: SignedOutBy | null) {
		this.signedOut = by;
		this.emit({ type: 'session.ended', message: 'Your session on this device has ended.' });
		if (by) this.emit({ type: 'signed.out', by });
	}

	/** What the last two messages by others in a conversation say about their devices. */
	mockDevices(conversationId: Id) {
		const [last, before] = (this.messages.get(conversationId) ?? []).filter((m) => m.authorId !== ME).reverse();
		for (const [m, device] of [[before, 'unapproved'], [last, 'unchecked']] as const) {
			m.device = device;
			this.emit({ type: 'message.checked', conversationId, messageId: m.id, device });
		}
	}

	/** Puts the backup in a state: flags, replaced backups. */
	mockBackup(state: Partial<Pick<BackupStatus, 'needsNewWay' | 'waitsForKey' | 'foreign' | 'old'>>) {
		const { old, ...flags } = state;
		if (old) this.oldBackups = structuredClone(old);
		Object.assign(this.backupFlags, flags);
		this.backupChanged();
	}

	/** A device signs in with the link made here; `approved` as by the link's secret. */
	mockNewSignIn(session: Id, approved: boolean) {
		this.emit({ type: 'signin.new', notice: { session, device: 'New device', method: 'new_device_link', at: Date.now(), approved: false } });
		if (approved) this.emit({ type: 'signin.approved', session });
	}

	mockRevocations(on: boolean) {
		this.revocations = on;
	}

	/** What the next sign-outs and losses do with the keys. */
	mockOutcome(outcome: { key: KeyRemoval; backup?: LostBackup }) {
		this.outcome = outcome;
	}

	async securityInfo(): Promise<SecurityInfo> {
		return this.delay({ backupExists: false, recoveryCode: false, services: [{ service: 'harmony-chat', url: 'https://mock.example', primary: true }] });
	}

	/** `mock-no-passkey` in the browser's storage: an account that has none, for the passkey gate. */
	private account: AccountInfo = { username: 'you', name: 'You', email: 'you@example.org', isAdmin: typeof window !== 'undefined' && !!window.localStorage?.getItem('mock-admin'), passkeys: typeof window !== 'undefined' && window.localStorage?.getItem('mock-no-passkey') ? [] : [{ id: 'pk1', name: 'Laptop', created: '2026-01-01' }, { id: 'pk2', name: 'Phone', created: '2026-02-01' }] };
	private codes = new Set<string>();

	needsPasskey(): Promise<boolean> {
		return this.delay(this.account.passkeys.length === 0);
	}

	async accountInfo(): Promise<AccountInfo> {
		return this.delay(structuredClone(this.account));
	}

	async updateAccount(name: string, email: string): Promise<void> {
		this.account = { ...this.account, name, email };
		const me = this.users.get(ME);
		if (me) me.displayName = name;
		await this.delay(null);
	}

	async newDeviceLink(): Promise<AccessLink> {
		const code = `MOCK${this.codes.size + 1}`;
		this.codes.add(code);
		return this.delay({ url: `https://id.example/lc/${code}#harmony-pair=secret`, code, expiresAt: Date.now() + 15 * 60_000 });
	}

	async cancelNewDeviceLink(code: string): Promise<void> {
		this.codes.delete(code);
		await this.delay(null);
	}

	async removePasskey(id: Id): Promise<void> {
		if (this.account.passkeys.length < 2) throw new Error('This is your only passkey.');
		this.account = { ...this.account, passkeys: this.account.passkeys.filter((p) => p.id !== id) };
		await this.delay(null);
	}

	managePasskeysLink(): string {
		return 'https://id.example/account';
	}

	passkeyLink(): Promise<string> {
		return this.delay('https://id.example/link');
	}

	async exportMyData(): Promise<{ name: string; blob: Blob }> {
		return this.delay({ name: 'export-you.tar.gz', blob: new Blob(['mock']) });
	}

	async deleteMyAccount(): Promise<void> {
		await this.delay(null);
	}

	async previewSignIn(code: string): Promise<SignInRequest> {
		if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code.trim())) throw new Error('That code is not right.');
		return this.delay({ device: 'Mock device', expiresIn: 300 });
	}

	async approveSignIn(_code: string): Promise<void> {
		await this.delay(null);
	}

	async denySignIn(_code: string): Promise<void> {
		await this.delay(null);
	}

	qrCode(text: string): QrModules | null {
		if (!text) return null;
		const size = 21;
		return { size, modules: Array.from({ length: size * size }, (_, i) => (i * 7 + text.length) % 3 === 0) };
	}

	async startDeviceSignIn(): Promise<SignInCode> {
		return this.delay({ code: 'ABCD-EFGH', url: 'https://mock.example/device?c=ABCD-EFGH', expiresIn: 600 });
	}

	async finishDeviceSignIn(): Promise<void> {
		await this.delay(null);
	}

	cancelDeviceSignIn(): void {}

	async openSignInCode(_input: string): Promise<void> {
		await this.delay(null);
	}

	private own: OwnProfile = {
		displayName: 'Mira Voss',
		fields: { name: '', bio: '', avatar: '', banner: '' },
		toConfirm: null,
		invalid: false,
		unsure: false
	};
	private trust = new Map<Id, 'invalid' | 'doubt'>();
	private uploadedPictures = new Map<string, Blob>();
	/** What the next answers ask about after a confirmation. */
	private moreQuestions: Partial<ProfileFields>[] = [];
	/** What was edited, confirmed and reported as seen, for the tests. */
	saved: Partial<ProfileFields>[] = [];
	confirmed: Partial<ProfileFields>[] = [];
	shownProfiles: Partial<ProfileFields>[] = [];
	private status: UserStatus = { custom: null, activity: null };

	async profileOf(user: Id, scope: ProfileScope): Promise<ProfileView> {
		const u = this.users.get(user);
		if (!u) throw new Error('That is not a valid address.');
		const all = [...this.communities.values()];
		const mutual = all.filter((c) => c.members.some((m) => m.userId === user)).map((c) => c.community);
		const here = scope.communityId ? this.communities.get(scope.communityId) : undefined;
		const member = here?.members.find((m) => m.userId === user);
		const trust = this.trust.get(user);
		return this.delay({
			user: trust === 'invalid' ? { ...u, displayName: u.handle.split('@')[0] } : u,
			root: u.handle,
			server: u.handle.split('@')[1] ?? '',
			hasBanner: trust !== 'invalid' && (user === PICTURED || (user === ME && !!this.own.fields.banner)),
			hasAvatar: trust !== 'invalid' && (user === PICTURED || (user === ME && !!this.own.fields.avatar)),
			...(user === ME && this.own.fields.bio ? { bio: this.own.fields.bio } : {}),
			...(user === ME ? { mine: this.own.fields } : {}),
			...(trust === 'doubt' ? { note: DOUBT_NOTE } : {}),
			mutual,
			roles: here ? here.roles.filter((r) => member?.roleIds.includes(r.id)) : [],
			...(member ? { joined: 1_700_000_000_000 } : {})
		});
	}

	async displayNameOf(user: Id): Promise<string | null> {
		return this.trust.get(user) === 'invalid' ? (this.users.get(user)?.handle.split('@')[0] ?? null) : null;
	}

	async myProfile(): Promise<OwnProfile> {
		return this.delay(this.own);
	}

	async uploadProfilePicture(file: File): Promise<{ id: string; picture: Blob }> {
		const id = `pic-${this.uploadedPictures.size + 1}`;
		this.uploadedPictures.set(id, file);
		return { id, picture: file };
	}

	private setOwn(values: Partial<ProfileFields>) {
		const fields = { ...this.own.fields, ...values };
		const displayName = fields.name || this.account.name;
		this.own = { ...this.own, fields, displayName };
		const me = this.users.get(ME);
		if (me) me.displayName = displayName;
	}

	async saveProfile(values: Partial<ProfileFields>): Promise<OwnProfile> {
		this.saved.push(structuredClone(values));
		this.setOwn(values);
		const open = Object.entries(this.own.toConfirm ?? {}).filter(([key]) => !(key in values));
		this.own = { ...this.own, toConfirm: open.length ? Object.fromEntries(open) : null, invalid: false };
		return this.delay(this.own);
	}

	async confirmProfile(values: Partial<ProfileFields>): Promise<OwnProfile> {
		this.confirmed.push(structuredClone(values));
		this.own = { ...this.own, toConfirm: null, invalid: false };
		const next = this.moreQuestions.shift();
		if (next) {
			this.setOwn(next);
			this.own = { ...this.own, toConfirm: next };
		}
		return this.delay(this.own);
	}

	async ownProfileShown(shown: Partial<ProfileFields>): Promise<OwnProfile> {
		if (Object.keys(shown).length) this.shownProfiles.push(structuredClone(shown));
		return this.delay(this.own);
	}

	/** The profile of somebody cannot be trusted (`invalid`), may be old (`doubt`), or is fine. */
	mockProfile(user: Id, state: 'invalid' | 'doubt' | 'ok') {
		if (state === 'ok') this.trust.delete(user);
		else this.trust.set(user, state);
	}

	/** Asks whether the own profile is right, about `values`; `later` are asked after those. */
	mockToConfirm(values: Partial<ProfileFields>, ...later: Partial<ProfileFields>[]) {
		this.moreQuestions = later;
		this.setOwn(values);
		this.own = { ...this.own, toConfirm: values };
		this.emit({ type: 'profile.updated', profile: structuredClone(this.own) });
	}

	/** Another device changes values, and no news of it arrives here. */
	mockElsewhere(values: Partial<ProfileFields>) {
		this.setOwn(values);
	}

	async loadStatus(): Promise<UserStatus> {
		return this.delay(this.status);
	}

	async setStatus(status: UserStatus): Promise<UserStatus> {
		this.status = status;
		this.emit({ type: 'status', userId: ME, status });
		return this.delay(status);
	}

	subscribe(listener: (event: BackendEvent) => void): Unsubscribe {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}
}
