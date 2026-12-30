// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * From the objects of `harmony-wasm` to the UI's types: the web side of the desktop's
 * `real/map.rs` and the event mapping of `real/live.rs`.
 */

import { DOUBT_NOTE, INVALID_NOTE, UNCHECKED_NOTE, UNSIGNED_NOTE } from '../logic/own-profile';
import { noteReadable, quietLeft } from '../logic/waiting';
import type * as W from './wasm-api';
import { layout, pins } from './wasm-spaces';
import type { StatusEmoji, UserStatus } from '../logic/status';
import type {
	BackupStatus,
	OwnProfile,
	ProfileFields,
	SignedOutBy,
	BackendEvent,
	CustomEmoji,
	EmojiGroup,
	Sticker,
	Category,
	Channel,
	Community,
	DeviceMark,
	DirectConversation,
	DmRequest,
	Member,
	Message,
	Pin,
	ThreadInfo,
	Presence,
	ReadState,
	Role,
	SignInNotice,
	User
} from './types';

/** `ada` of `ada@example.org`. */
export const localPart = (fid: string) => fid.split('@')[0] || fid;

/** Someone the app knows only by address: named by its local part, like the desktop. */
export const userOf = (fid: string, name?: string | null): User => ({
	id: fid,
	handle: fid,
	displayName: name?.trim() || localPart(fid),
	presence: 'offline'
});

/** The text of a message and how it was delivered. A message that cannot be read yet or is
 * invalid says so, and nothing else about encryption ever shows (desktop `map::content`). */
/** What a message says about its device. While the answer is awaited it says nothing. */
export function toDeviceMark(verification: string): DeviceMark | undefined {
	if (verification === 'unapproved') return 'unapproved';
	return verification === 'approvalUnanswered' ? 'unchecked' : undefined;
}

export function toMessage(m: W.ChatMessage, me?: string): Message {
	const out: Message = {
		id: m.id,
		// A thread's messages belong to the thread, which the app treats like a conversation.
		conversationId: m.thread_id ?? m.channel_id,
		authorId: m.author,
		content: '',
		createdAt: m.created_at,
		replyTo: m.body?.reply_to ?? undefined,
		...(m.thread_id ? { inThread: true, channelId: m.channel_id } : {}),
		reactions: [],
		attachments: [],
		delivery: 'sent'
	};
	// Finds the copy that waits for this one, when the event comes before the answer or instead of it.
	if (m.client_ref && m.author === me) out.nonce = m.client_ref;
	// A reaction whose emoji cannot be read is left out (desktop `map::reactions`).
	for (const r of m.reactions ?? []) {
		if (r.emoji) out.reactions.push({ emoji: r.emoji, userIds: r.me && me ? [me] : [], count: r.count, tag: r.tag, me: r.me, ...(r.pictures?.length ? { pictures: r.pictures } : {}) });
	}
	if (m.dropped_pictures?.length) out.droppedPictures = m.dropped_pictures;
	if (m.edited) out.editedAt = m.created_at;
	if (m.state === 'ready' && m.body) {
		out.content = m.body.text;
		out.attachments = m.body.attachments.map((a) => ({ id: a.id, name: a.name, size: a.size, mime: a.mime, ...(a.width && a.height ? { width: a.width, height: a.height } : {}), ref: a }));
		if (m.body.sticker) out.sticker = m.body.sticker;
		if (m.body.expressions?.length) out.emojiPictures = Object.fromEntries(m.body.expressions.map((x) => [x.id, x.picture]));
		if (m.body.webhook) out.webhook = m.body.webhook.name;
		const device = toDeviceMark(m.body.verification);
		if (device) out.device = device;
	} else if (m.state === 'rejected') {
		out.content = 'This message could not be verified.';
		out.delivery = 'problem';
		out.problem = m.reason ?? 'rejected';
	} else {
		out.content = 'Waiting for the keys to read this message...';
		out.delivery = 'problem';
		out.problem = 'This message cannot be read yet. It appears once this device has the keys.';
		out.waiting = true;
		// The quiet time starts when the app first has it, shown or not.
		quietLeft(m.id);
	}
	if (!out.waiting) noteReadable(m.id);
	return out;
}

export const toPin = (p: W.Pin, me?: string): Pin => ({
	message: toMessage(p.message, me),
	pinnedBy: p.pinned_by,
	pinnedAt: p.pinned_at
});

const PRESENCES: Presence[] = ['online', 'idle', 'dnd', 'offline'];
export const toPresence = (status: string): Presence => PRESENCES.find((p) => p === status) ?? 'offline';

/** Unread and mention counts from the account's read states: a channel with a newer message than
 * the last one read counts as one unread; the server does not count messages (desktop `map::counts`). */
export function toReadStates(channels: { id: string; last_message_id?: string | null }[], states: W.ReadState[]): ReadState[] {
	const out: ReadState[] = [];
	for (const c of channels) {
		const state = states.find((s) => s.channel_id === c.id);
		const read = state?.last_read_id ?? null;
		const unread = c.last_message_id && (read === null || read < c.last_message_id) ? 1 : 0;
		const mentions = state?.mention_count ?? 0;
		if (unread > 0 || mentions > 0) {
			out.push({ conversationId: c.id, lastReadId: read, unread: Math.max(unread, mentions > 0 ? 1 : 0), mentions, ...(c.last_message_id ? { newestId: c.last_message_id } : {}) });
		}
	}
	return out;
}

export function toCommunity(c: W.Community): Community {
	const out: Community = { id: c.id, name: c.name, ownerId: c.owner ?? '' };
	if (c.description) out.description = c.description;
	if (c.host) out.host = c.host;
	return out;
}

export const isText = (kind: string) => kind === 'text' || kind === 'announcement' || kind === 'forum';

function toChannel(c: W.Channel, communityId: string, categories: Set<string>): Channel {
	const out: Channel = {
		id: c.id,
		communityId,
		categoryId: c.parent_id && categories.has(c.parent_id) ? c.parent_id : null,
		name: c.name ?? 'channel',
		position: c.position ?? 0
	};
	if (c.topic) out.topic = c.topic;
	if (c.type === 'announcement' || c.type === 'forum') out.kind = c.type;
	if (c.slowmode_seconds) out.slowmode = c.slowmode_seconds;
	// The library says so, from what the channel is encrypted for.
	if (c.private) out.private = true;
	return out;
}

/** The categories of a community, its text channels and its voice channels, in order. */
export function toStructure(view: W.CommunityView): { categories: Category[]; channels: Channel[]; voice: Channel[] } {
	const id = view.community.id;
	const sorted = [...view.channels].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id));
	const cats = sorted.filter((c) => c.type === 'category');
	const known = new Set(cats.map((c) => c.id));
	return {
		categories: cats.map((c) => ({ id: c.id, communityId: id, name: c.name ?? 'Category', position: c.position ?? 0 })),
		channels: sorted.filter((c) => isText(c.type)).map((c) => toChannel(c, id, known)),
		voice: sorted.filter((c) => c.type === 'voice').map((c) => ({ ...toChannel(c, id, known), kind: 'voice' as const }))
	};
}

const hex = (rgb: number) => '#' + rgb.toString(16).padStart(6, '0');

export function toMembers(
	members: W.Member[],
	roles: W.Role[]
): { roles: Role[]; members: Member[]; users: User[] } {
	return {
		roles: roles.map((r) => {
			const role: Role = { id: r.id, name: r.name, position: r.position, hoist: r.hoist };
			if (r.mentionable) role.mentionable = true;
			if (r.color) role.color = hex(r.color);
			return role;
		}),
		members: members.map((m) => ({ userId: m.fid, roleIds: m.roles, ...(m.nick?.trim() ? { nick: m.nick.trim() } : {}) })),
		users: members.map((m) => userOf(m.fid))
	};
}

const MENTION_EVERYONE = 1n << 6n;
const ADMINISTRATOR = 1n << 31n;
const MANAGE_EXPRESSIONS = 1n << 24n;

/** Whether the caller may mention `@everyone` and every role: the owner, administrators, and those
 * with the bit in `@everyone` (whose id is the community's) or their roles (desktop `map::perms`). */
export function mayMentionEveryone(view: W.CommunityView): boolean {
	return mayDo(view, MENTION_EVERYONE);
}

/** Whether the caller may add, rename and delete the community's emoji and stickers. */
export function mayManageExpressions(view: W.CommunityView): boolean {
	return mayDo(view, MANAGE_EXPRESSIONS);
}

function mayDo(view: W.CommunityView, bit: bigint): boolean {
	const me = view.me;
	if (!me) return false;
	if (view.community.owner === me.fid) return true;
	let bits = 0n;
	for (const r of view.roles ?? []) {
		if (r.id !== view.community.id && !me.roles.includes(r.id)) continue;
		try {
			bits |= BigInt(r.permissions ?? '0');
		} catch {
			// not a number: no bits
		}
	}
	return (bits & (ADMINISTRATOR | bit)) !== 0n;
}

/** When the message with this id was made: the first ten characters of a ULID are the time. */
function madeAt(id: string | null | undefined): number | undefined {
	if (!id || !ULID.test(id)) return undefined;
	let ms = 0;
	for (const c of id.slice(0, 10).toUpperCase()) ms = ms * 32 + '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.indexOf(c);
	return ms;
}

export const toDm = (c: W.Channel): DirectConversation => ({
	id: c.id,
	kind: c.type === 'group_dm' ? 'group' : 'dm',
	name: c.name?.trim() || undefined,
	memberIds: c.recipients ?? [],
	lastMessageAt: madeAt(c.last_message_id) ?? c.created_at ?? 0,
	...(c.host ? { host: c.host } : {}),
	...(c.pending_recipients?.length ? { pending: c.pending_recipients } : {})
});

export function toDmRequest(r: W.DmRequest): DmRequest {
	const out: DmRequest = {
		id: r.id,
		from: r.from,
		conversationId: r.channel_id,
		name: r.display_name?.trim() || localPart(r.from),
		ignored: r.ignored,
		createdAt: r.created_at
	};
	if (r.host !== r.from.slice(r.from.lastIndexOf('@') + 1)) out.server = r.host;
	const text = r.message?.text;
	if (text?.trim()) out.text = text;
	return out;
}

export const toThread = (t: W.ChatThread): ThreadInfo => ({
	id: t.id,
	channelId: t.channel_id,
	name: t.name,
	ownerId: t.owner,
	...(t.origin_message_id ? { origin: t.origin_message_id } : {}),
	archived: t.archived,
	locked: t.locked,
	autoArchiveMinutes: t.auto_archive_minutes,
	lastActivity: t.last_activity_at,
	...(t.last_message_id ? { lastMessage: t.last_message_id } : {}),
	messageCount: t.message_count,
	createdAt: t.created_at,
	...(t.last_read_id ? { lastRead: t.last_read_id } : {}),
	mentionCount: t.mention_count
});

export const toSignIn = (s: W.SignIn): SignInNotice => ({
	session: s.session_id,
	device: s.client_hint ?? 'Unknown device',
	method: s.sign_in_method,
	at: s.signed_in_at,
	approved: s.approved
});

/** The UI events of a chat event, for this device (`fid`, `sessionId`); desktop `live.rs`. */
export function toEvents(e: W.ChatEvent, me: { fid: string; sessionId: string }): BackendEvent[] {
	switch (e.type) {
		case 'connected':
			return [{ type: 'connection', connected: true, resumed: e.resumed, host: e.host, home: e.home }];
		case 'sessionEnded':
			return [{ type: 'session.ended', message: e.reason }];
		case 'disconnected':
			return [{ type: 'connection', connected: false, host: e.host, home: e.home }];
		case 'hostUnavailable':
			return [{ type: 'host.unavailable', host: e.host, communityIds: e.communityIds }];
		case 'hostAvailable':
			return [{ type: 'host.available', host: e.host }];
		case 'messageCreated':
			return [{ type: 'message.created', message: toMessage(e.message, me.fid) }];
		case 'messageDecrypted':
			return [{ type: 'message.created', message: toMessage(e.message, me.fid), late: true }];
		case 'messageUpdated':
			return e.body
				? [
						{
							type: 'message.edited',
							conversationId: e.channel_id,
							messageId: e.message_id,
							authorId: e.author,
							content: e.body.text,
							device: toDeviceMark(e.body.verification)
						}
					]
				: [];
		case 'senderChecked':
			return [
				{ type: 'message.checked', conversationId: e.channel_id, messageId: e.message_id, device: toDeviceMark(e.verification) }
			];
		case 'messageDeleted':
			return [{ type: 'message.deleted', conversationId: e.channel_id, messageId: e.id }];
		case 'reactionAdded':
		case 'reactionRemoved': {
			const out: BackendEvent = {
				type: 'reaction.changed',
				conversationId: e.channel_id,
				messageId: e.message_id,
				tag: e.tag,
				userId: e.fid,
				added: e.type === 'reactionAdded',
				count: e.count
			};
			if (e.type === 'reactionAdded' && e.emoji) out.emoji = e.emoji;
			if (e.type === 'reactionAdded' && e.pictures?.length) out.pictures = e.pictures;
			return [out];
		}
		case 'typing':
			return [{ type: 'typing', conversationId: e.channel_id, userId: e.fid }];
		case 'threadChanged':
			return [{ type: 'thread.changed', thread: toThread(e.thread) }];
		case 'threadRemoved':
			return [{ type: 'thread.removed', channelId: e.channel_id, threadId: e.thread_id }];
		case 'threadReadState':
			return [{ type: 'thread.read', channelId: e.channel_id, threadId: e.thread_id, lastRead: e.last_read_id, mentions: e.mention_count }];
		case 'threadReadReceipt':
			return e.fid === me.fid ? [] : [{ type: 'receipt', conversationId: e.thread_id, userId: e.fid, upTo: e.last_read_id, at: Date.now() }];
		case 'pinsChanged':
			return [{ type: 'pins.changed', conversationId: e.channel_id }];
		case 'expressionsChanged':
			return [{ type: 'expressions.changed', communityId: e.community_id }];
		case 'webhooksChanged':
			return [{ type: 'webhooks.changed', communityId: e.community_id }];
		case 'commandsUpdated':
			return [{ type: 'commands.updated', communityId: e.community_id, bot: e.bot, commands: e.commands.map((c) => ({ bot: e.bot, ...c })) }];
		case 'ready':
			// Who is online at start (desktop `apply_ready`); this account's own status is its own.
			return e.presences
				.filter((p) => p.fid !== me.fid)
				.flatMap((p) => [
					{ type: 'presence' as const, userId: p.fid, presence: toPresence(p.status) },
					{ type: 'status' as const, userId: p.fid, status: toStatus({ custom: p.custom_status ?? null, activity: p.activity ?? null }, p.host || e.host) }
				]);
		case 'presence': {
			const presence: BackendEvent = { type: 'presence', userId: e.fid, presence: toPresence(e.status) };
			// Its own custom status comes with `statusUpdated`; `offline` about oneself carries none.
			if (e.fid === me.fid) return [presence];
			return [presence, { type: 'status', userId: e.fid, status: toStatus({ custom: e.custom_status ?? null, activity: e.activity ?? null }, e.host) }];
		}
		case 'statusUpdated':
			return [{ type: 'status', userId: me.fid, status: toStatus(e.status) }];
		case 'readStateUpdated':
			return [{ type: 'read.updated', conversationId: e.state.channel_id, lastReadId: e.state.last_read_id, mentions: e.state.mention_count }];
		case 'spacesUpdated':
			return [{ type: 'rail.changed', layout: layout(e.items), pins: pins(e.items) }];
		case 'notificationSettingsUpdated':
			return [{ type: 'notif.changed', scope: e.scope, id: e.id, level: e.level ?? null, mutedUntil: e.muted_until ?? null }];
		case 'readReceipt':
			return e.fid === me.fid ? [] : [{ type: 'receipt', conversationId: e.channel_id, userId: e.fid, upTo: e.last_read_id, at: e.read_at }];
		case 'communityCreated':
			return [{ type: 'community.created', community: toCommunity(e.community.community), ...toStructure(e.community) }];
		case 'communityRemoved':
			return [{ type: 'community.removed', communityId: e.community_id, reason: e.reason }];
		case 'channelCreated':
			if (!e.channel.community_id) return [];
			// A category (or another kind) is not in the list: the community's structure loads again.
			if (!isText(e.channel.type)) return [{ type: 'community.changed', communityId: e.channel.community_id }];
			// The category is checked when the community is loaded again; keep it as sent.
			return [
				{
					type: 'channel.created',
					channel: toChannel(e.channel, e.channel.community_id, new Set(e.channel.parent_id ? [e.channel.parent_id] : []))
				}
			];
		case 'communityChanged':
			return [{ type: 'community.changed', communityId: e.community_id }];
		// Someone joined or left: the member list loads again.
		case 'memberJoined':
			return [{ type: 'community.changed', communityId: e.member.community_id }];
		case 'memberRemoved':
			return [{ type: 'community.changed', communityId: e.community_id }];
		case 'communityUpdated':
			return [{ type: 'community.changed', communityId: e.community.id }];
		// Who is in a channel's encryption group may be somebody else now.
		case 'keysUpdated':
		case 'groupLeft':
			return [{ type: 'readers.changed' }];
		case 'channelUpdated':
			return e.channel.community_id ? [{ type: 'community.changed', communityId: e.channel.community_id }, { type: 'readers.changed' }] : [];
		case 'channelDeleted':
			// A deleted category frees its channels, which only the reload shows.
			return [
				{ type: 'channel.deleted', communityId: e.community_id, channelId: e.id },
				{ type: 'community.changed', communityId: e.community_id }
			];
		case 'dmCreated':
			return [{ type: 'conversation.created', conversation: toDm(e.channel) }];
		// Only who has yet to accept is taken from an update. An older server leaves the list out.
		case 'dmUpdated':
			return e.channel.pending_recipients ? [{ type: 'conversation.pending', conversationId: e.channel.id, pending: e.channel.pending_recipients }] : [];
		case 'dmRequest':
			return [{ type: 'dm.request', request: toDmRequest(e.request) }];
		case 'approvalNeeded':
			return [{ type: 'approval.changed', approval: 'waiting' }];
		case 'newSignIn':
			return [{ type: 'signin.new', notice: toSignIn(e.sign_in) }];
		case 'verificationCode':
			return e.session_id === me.sessionId ? [{ type: 'approval.code', code: e.code }] : [];
		case 'deviceRefused':
			return [{ type: 'signin.refused', userId: e.fid, mine: e.fid === me.fid, reason: e.reason, inCall: e.call !== null, conversations: e.channel_ids }];
		case 'participantsChanged':
			return [{ type: 'participants.changed', conversationId: e.channel_id }];
		case 'deviceApproved': {
			const out: BackendEvent[] = [];
			if (e.session_id === me.sessionId) out.push({ type: 'approval.changed', approval: 'approved' });
			out.push({ type: 'signin.approved', session: e.session_id });
			return out;
		}
		case 'signedOut':
			return [{ type: 'signed.out', by: toSignedOut(e.by) }];
		case 'signOutsPending':
			return [{ type: 'signouts.pending', sessions: e.sessions }];
		case 'backupChanged':
			return [{ type: 'backup.changed', status: toBackupStatus(e.status) }];
		default:
			return [];
	}
}

export const toSignedOut = (by: W.SignedOutBy): SignedOutBy => ({ name: by.name, at: by.at, reason: by.reason });

export const toBackupStatus = (s: W.VaultStatus): BackupStatus => ({
	exists: s.exists,
	hasPasskey: s.has_passkey,
	hasRecoveryCode: s.has_recovery_code,
	holdsKey: s.this_device_holds_key,
	records: s.record_count,
	needsNewWay: s.needs_new_way,
	waitsForKey: s.waits_for_key,
	foreign: s.foreign,
	old: s.old.map((o) => ({
		id: o.vault_id,
		frozenAt: o.frozen_at,
		records: o.record_count,
		hasRecoveryCode: o.has_recovery_code,
		hasPasskey: o.has_passkey,
		finished: o.finished,
		goesAt: o.goes_at,
		read: o.read
	}))
});

/** An id of the host's: what a community emoji of a status must be named by before anything is
 * fetched for it. */
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

/** A status as the app has it (desktop `map::status_from`); `host`: the server it is from. */
export function toStatus(s: W.RawUserStatus, host?: string): UserStatus {
	const c = s.custom;
	const raw = c?.emoji;
	const emoji: StatusEmoji | null = !raw
		? null
		: 'unicode' in raw
			? { unicode: raw.unicode }
			: ULID.test(raw.custom.community_id) && ULID.test(raw.custom.id)
				? { custom: { communityId: raw.custom.community_id, id: raw.custom.id, name: raw.custom.name, ...(host ? { host } : {}) } }
				: { unicode: `:${raw.custom.name}:` };
	const custom = c && (emoji || c.text) ? { emoji, text: c.text ?? '', ...(c.expires_at ? { expiresAt: c.expires_at } : {}) } : null;
	return { custom, activity: s.activity ?? null };
}

/** A status as `setStatus` sends it. */
export function fromStatus(s: UserStatus): W.RawUserStatus {
	const c = s.custom;
	return {
		custom: c
			? {
					...(c.emoji
						? { emoji: 'unicode' in c.emoji ? { unicode: c.emoji.unicode } : { custom: { community_id: c.emoji.custom.communityId, id: c.emoji.custom.id, name: c.emoji.custom.name } } }
						: {}),
					...(c.text ? { text: c.text } : {}),
					...(c.expiresAt ? { expires_at: c.expiresAt } : {})
				}
			: null,
		activity: s.activity
	};
}

export const toEmoji = (e: W.RawEmoji): CustomEmoji => ({ id: e.id, name: e.name, animated: e.animated });
export const toEmojiGroup = (g: W.RawEmojiGroup): EmojiGroup => ({ communityId: g.community_id, name: g.community_name, own: g.own, sendable: g.sendable, emoji: g.emoji.map(toEmoji) });
export const toSticker = (s: W.RawSticker): Sticker => ({ id: s.id, name: s.name, description: s.description ?? '', animated: s.animated });

// --- signed profiles (harmony-chat §2.11.7) --------------------------------

const PROFILE_KEYS = { name: 'display_name', bio: 'bio', avatar: 'avatar', banner: 'banner' } as const;

/** The app's names of the fields to the library's; `empty` is what `''` becomes. */
export function toWireFields<E extends string | null>(values: Partial<ProfileFields>, empty: E): Partial<Record<W.ProfileField, string | E>> {
	return Object.fromEntries(Object.entries(values).map(([k, v]) => [PROFILE_KEYS[k as keyof ProfileFields], v === '' ? empty : v]));
}

/** What the card says about a profile that is not as it should be. */
export function profileNote(p: W.Profile): string | undefined {
	if (p.state === 'invalid') return INVALID_NOTE;
	if (p.state === 'unsigned' && p.problem === 'signed_before') return UNSIGNED_NOTE;
	if (p.state === 'verified') return p.outdated || p.problem !== null ? DOUBT_NOTE : undefined;
	return p.state === 'unchecked' || p.problem === 'no_answer' ? UNCHECKED_NOTE : undefined;
}

export function toOwnProfile(p: W.Profile): OwnProfile {
	const fields: ProfileFields = {
		name: p.name_from_account ? '' : (p.display_name ?? ''),
		bio: p.bio ?? '',
		avatar: p.avatar ?? '',
		banner: p.banner ?? ''
	};
	let toConfirm: Partial<ProfileFields> | null = null;
	if (p.to_confirm) {
		toConfirm = {};
		for (const [key, wire] of Object.entries(PROFILE_KEYS) as [keyof ProfileFields, W.ProfileField][]) {
			const value = p.to_confirm[wire];
			if (value !== undefined) toConfirm[key] = fields[key] = value;
		}
	}
	return {
		displayName: toConfirm?.name || p.display_name?.trim() || userOf(p.fid).displayName,
		fields,
		toConfirm,
		invalid: p.state === 'invalid',
		unsure: p.problem === 'no_answer'
	};
}
