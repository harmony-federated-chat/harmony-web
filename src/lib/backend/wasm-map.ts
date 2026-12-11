// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * From the objects of `harmony-wasm` to the UI's types: the web side of the desktop's
 * `real/map.rs` and the event mapping of `real/live.rs`.
 */

import type * as W from './wasm-api';
import type {
	BackendEvent,
	Category,
	Channel,
	Community,
	DirectConversation,
	DmRequest,
	Member,
	Message,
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
export function toMessage(m: W.ChatMessage): Message {
	const out: Message = {
		id: m.id,
		conversationId: m.channel_id,
		authorId: m.author,
		content: '',
		createdAt: m.created_at,
		replyTo: m.body?.reply_to ?? undefined,
		reactions: [],
		attachments: [],
		delivery: 'sent'
	};
	if (m.edited) out.editedAt = m.created_at;
	if (m.state === 'ready' && m.body) {
		out.content = m.body.text;
	} else if (m.state === 'rejected') {
		out.content = 'This message could not be verified.';
		out.delivery = 'problem';
		out.problem = m.reason ?? 'rejected';
	} else {
		out.content = 'Waiting for the keys to read this message...';
		out.delivery = 'problem';
		out.problem = 'This message cannot be read yet. It appears once this device has the keys.';
	}
	return out;
}

export const toCommunity = (c: W.Community): Community => ({ id: c.id, name: c.name, ownerId: c.owner ?? '' });

const isText = (kind: string) => kind === 'text' || kind === 'announcement' || kind === 'forum';

function toChannel(c: W.Channel, communityId: string, categories: Set<string>): Channel {
	const out: Channel = {
		id: c.id,
		communityId,
		categoryId: c.parent_id && categories.has(c.parent_id) ? c.parent_id : null,
		name: c.name ?? 'channel',
		position: c.position ?? 0
	};
	if (c.topic) out.topic = c.topic;
	return out;
}

/** The categories of a community and its text channels, in order. Voice channels are left
 * out: voice is not built yet (desktop `map::categories`). */
export function toStructure(view: W.CommunityView): { categories: Category[]; channels: Channel[] } {
	const id = view.community.id;
	const sorted = [...view.channels].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id.localeCompare(b.id));
	const cats = sorted.filter((c) => c.type === 'category');
	const known = new Set(cats.map((c) => c.id));
	return {
		categories: cats.map((c) => ({ id: c.id, communityId: id, name: c.name ?? 'Category', position: c.position ?? 0 })),
		channels: sorted.filter((c) => isText(c.type)).map((c) => toChannel(c, id, known))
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
			if (r.color) role.color = hex(r.color);
			return role;
		}),
		members: members.map((m) => ({ userId: m.fid, roleIds: m.roles })),
		users: members.map((m) => userOf(m.fid, m.nick))
	};
}

export const toDm = (c: W.Channel): DirectConversation => ({
	id: c.id,
	kind: c.type === 'group_dm' ? 'group' : 'dm',
	name: c.name?.trim() || undefined,
	memberIds: c.recipients ?? [],
	lastMessageAt: c.created_at ?? 0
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
	const text = r.message?.text;
	if (text?.trim()) out.text = text;
	return out;
}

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
			return [{ type: 'connection', connected: true }];
		case 'disconnected':
			return [{ type: 'connection', connected: false }];
		case 'messageCreated':
		case 'messageDecrypted':
			// The list replaces a message with the same id: a decrypted one takes its place.
			return [{ type: 'message.created', message: toMessage(e.message) }];
		case 'messageUpdated':
			return e.body
				? [{ type: 'message.edited', conversationId: e.channel_id, messageId: e.message_id, content: e.body.text }]
				: [];
		case 'messageDeleted':
			return [{ type: 'message.deleted', conversationId: e.channel_id, messageId: e.id }];
		case 'communityCreated':
			return [{ type: 'community.created', community: toCommunity(e.community.community), ...toStructure(e.community) }];
		case 'communityRemoved':
			return [{ type: 'community.removed', communityId: e.community_id }];
		case 'channelCreated':
			if (!e.channel.community_id || !isText(e.channel.type)) return [];
			// The category is checked when the community is loaded again; keep it as sent.
			return [
				{
					type: 'channel.created',
					channel: toChannel(e.channel, e.channel.community_id, new Set(e.channel.parent_id ? [e.channel.parent_id] : []))
				}
			];
		case 'channelDeleted':
			return [{ type: 'channel.deleted', communityId: e.community_id, channelId: e.id }];
		case 'dmCreated':
			return [{ type: 'conversation.created', conversation: toDm(e.channel) }];
		case 'dmRequest':
			return [{ type: 'dm.request', request: toDmRequest(e.request) }];
		case 'approvalNeeded':
			return [{ type: 'approval.changed', approval: 'waiting' }];
		case 'newSignIn':
			return [{ type: 'signin.new', notice: toSignIn(e.sign_in) }];
		case 'verificationCode':
			return e.session_id === me.sessionId ? [{ type: 'approval.code', code: e.code }] : [];
		case 'deviceApproved': {
			const out: BackendEvent[] = [];
			if (e.session_id === me.sessionId) out.push({ type: 'approval.changed', approval: 'approved' });
			out.push({ type: 'signin.approved', session: e.session_id });
			return out;
		}
		default:
			return [];
	}
}
