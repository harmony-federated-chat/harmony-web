// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type * as W from './wasm-api';
import {
	profileNote,
	toOwnProfile,
	localPart,
	toCommunity,
	toDm,
	toDmRequest,
	toEvents,
	toMembers,
	mayMentionEveryone,
	mayManageExpressions,
	toMessage,
	toSignIn,
	toStructure,
	userOf,
	toReadStates
} from './wasm-map';

const ME = 'alice@chat.example';
const BOB = 'bob@chat.example';

function wire(over: Partial<W.ChatMessage> = {}): W.ChatMessage {
	return {
		id: 'm1',
		channel_id: 'ch1',
		author: BOB,
		session_id: 's1',
		created_at: 1_700_000_000_000,
		edited: false,
		thread_id: null,
		state: 'ready',
		body: {
			text: 'hello',
			format: 'markdown',
			reply_to: null,
			silent: false,
			verification: 'currentVerified',
			attachments: [],
			sticker: null
		},
		...over
	};
}

describe('messages', () => {
	it('maps a readable message', () => {
		expect(toMessage(wire())).toEqual({
			id: 'm1',
			conversationId: 'ch1',
			authorId: BOB,
			content: 'hello',
			createdAt: 1_700_000_000_000,
			replyTo: undefined,
			reactions: [],
			attachments: [],
			delivery: 'sent'
		});
	});

	it('keeps the reply and marks an edit', () => {
		const body = { ...wire().body!, reply_to: 'm0' };
		const m = toMessage(wire({ edited: true, body }));
		expect(m.replyTo).toBe('m0');
		expect(m.editedAt).toBe(1_700_000_000_000);
	});

	// The desktop's `map::content`: only unreadable messages show a problem.
	it('shows a message that cannot be read yet as waiting for the keys', () => {
		const m = toMessage(wire({ state: 'pending', pending: 'key', body: undefined }));
		expect(m.delivery).toBe('problem');
		expect(m.content).toContain('Waiting');
		expect(m.problem).toContain('cannot be read yet');
		expect(m.waiting).toBe(true);
	});

	it('shows a rejected message as not verified, with the reason', () => {
		const m = toMessage(wire({ state: 'rejected', reason: 'bad signature', body: undefined }));
		expect(m.delivery).toBe('problem');
		expect(m.content).toBe('This message could not be verified.');
		expect(m.problem).toBe('bad signature');
		expect(m.waiting).toBeUndefined();
	});
});

describe('communities and channels', () => {
	it('maps a community with its owner', () => {
		expect(toCommunity({ id: 'g1', name: 'Friends', owner: ME })).toEqual({ id: 'g1', name: 'Friends', ownerId: ME });
		expect(toCommunity({ id: 'g1', name: 'Friends' }).ownerId).toBe('');
	});

	it('orders categories and text channels and leaves out voice', () => {
		const view: W.CommunityView = {
			community: { id: 'g1', name: 'Friends' },
			channels: [
				{ id: 'c2', type: 'text', name: 'random', parent_id: 'cat1', position: 2 },
				{ id: 'cat1', type: 'category', name: 'Text channels', position: 0 },
				{ id: 'c1', type: 'text', name: 'general', parent_id: 'cat1', position: 1, topic: 'Hi' },
				{ id: 'v1', type: 'voice', name: 'Lounge', parent_id: 'cat1', position: 3 },
				{ id: 'c3', type: 'announcement', name: 'news', position: 4, parent_id: 'gone' }
			]
		};
		// The library says what is private, not the overwrites: it is what the channel is encrypted for.
		const [first, ...rest] = view.channels;
		const deny = [{ type: 'role' as const, id: 'g1', allow: '0', deny: '1' }];
		const marked = toStructure({ ...view, channels: [{ ...first, overwrites: deny }, ...rest.map((c) => ({ ...c, private: true }))] });
		const all = [...marked.channels, ...marked.voice];
		expect(all.filter((c) => c.id !== first.id).every((c) => c.private)).toBe(true);
		expect(all.find((c) => c.id === first.id)?.private).toBeUndefined();

		const s = toStructure(view);
		expect(s.categories).toEqual([{ id: 'cat1', communityId: 'g1', name: 'Text channels', position: 0 }]);
		expect(s.channels.map((c) => [c.id, c.categoryId])).toEqual([
			['c1', 'cat1'],
			['c2', 'cat1'],
			['c3', null]
		]);
		expect(s.channels[0]).toEqual({
			id: 'c1',
			communityId: 'g1',
			categoryId: 'cat1',
			name: 'general',
			topic: 'Hi',
			position: 1
		});
	});

	it('maps members and roles, with people named by their address', () => {
		const r = toMembers(
			[
				{ community_id: 'g1', fid: ME, roles: [] },
				{ community_id: 'g1', fid: BOB, roles: ['r1'], nick: 'Bobby' }
			],
			[{ id: 'r1', name: 'Mods', color: 0x00ff80, position: 2, hoist: true }]
		);
		expect(r.roles).toEqual([{ id: 'r1', name: 'Mods', color: '#00ff80', position: 2, hoist: true }]);
		expect(r.members).toEqual([
			{ userId: ME, roleIds: [] },
			{ userId: BOB, roleIds: ['r1'], nick: 'Bobby' }
		]);
		expect(r.users.map((u) => u.displayName)).toEqual(['alice', 'bob']);
	});

	it('carries whether a role can be mentioned', () => {
		const r = toMembers([], [{ id: 'r1', name: 'Mods', position: 2, hoist: true, mentionable: true }]);
		expect(r.roles[0].mentionable).toBe(true);
	});

	it('keeps a nick on the member, never as the name of the person', () => {
		const r = toMembers([{ community_id: 'g1', fid: BOB, roles: [], nick: ' Bobby ' }], []);
		expect(r.members).toEqual([{ userId: BOB, roleIds: [], nick: 'Bobby' }]);
		expect(r.users[0].displayName).toBe('bob');
	});

	// Ported from the desktop's map.rs test of the MENTION_EVERYONE bit.
	it('the mention-everyone bit decides what may be mentioned', () => {
		const view = (me: string, bits: string) => ({
			community: { id: 'c1', name: 'Club', owner: 'ada@x.org' },
			channels: [],
			roles: [
				{ id: 'c1', name: '@everyone', position: 0, hoist: false, permissions: '2' },
				{ id: 'r1', name: 'Mod', position: 3, hoist: false, permissions: bits }
			],
			me: { community_id: 'c1', fid: me, roles: ['r1'] }
		});
		expect(mayMentionEveryone(view('bob@x.org', '2'))).toBe(false);
		expect(mayMentionEveryone(view('bob@x.org', '66'))).toBe(true);
		expect(mayMentionEveryone(view('bob@x.org', '2147483648'))).toBe(true);
		expect(mayMentionEveryone(view('ada@x.org', '0'))).toBe(true);
		expect(mayMentionEveryone({ community: { id: 'c1', name: 'x' }, channels: [] })).toBe(false);
	});

	// MANAGE_EXPRESSIONS is bit 24 (desktop `real/map.rs`).
	it('the manage-expressions bit decides who may change the emoji and stickers', () => {
		const view = (me: string, bits: string) => ({
			community: { id: 'c1', name: 'Club', owner: 'ada@x.org' },
			channels: [],
			roles: [{ id: 'r1', name: 'Mod', position: 3, hoist: false, permissions: bits }],
			me: { community_id: 'c1', fid: me, roles: ['r1'] }
		});
		expect(mayManageExpressions(view('bob@x.org', '64'))).toBe(false);
		expect(mayManageExpressions(view('bob@x.org', String(1 << 24)))).toBe(true);
		expect(mayManageExpressions(view('bob@x.org', '2147483648'))).toBe(true);
		expect(mayManageExpressions(view('ada@x.org', '0'))).toBe(true);
	});
});

describe('people and DMs', () => {
	it('names an unknown person by the local part of the address', () => {
		expect(localPart(BOB)).toBe('bob');
		expect(userOf(BOB)).toEqual({ id: BOB, handle: BOB, displayName: 'bob', presence: 'offline' });
		expect(userOf(BOB, 'Bobby')).toMatchObject({ displayName: 'Bobby' });
	});

	it('maps a DM and a group DM', () => {
		const dm = toDm({ id: 'd1', type: 'dm', recipients: [ME, BOB], created_at: 5 });
		expect(dm).toEqual({ id: 'd1', kind: 'dm', name: undefined, memberIds: [ME, BOB], lastMessageAt: 5 });
		const group = toDm({ id: 'd2', type: 'group_dm', name: 'Trip', recipients: [BOB] });
		expect(group.kind).toBe('group');
		expect(group.name).toBe('Trip');
		expect(group.lastMessageAt).toBe(0);
	});

	it('dates a DM by its last message, whose id holds the time', () => {
		const at = (last_message_id: string | null) => toDm({ id: 'd1', type: 'dm', recipients: [ME, BOB], created_at: 5, last_message_id }).lastMessageAt;
		expect(at('01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(1469922850259);
		expect(at('not an id')).toBe(5);
		expect(at(null)).toBe(5);
	});

	it('maps the name of a webhook message', () => {
		const m = toMessage({
			id: 'm1',
			channel_id: 'c1',
			author: 'webhook:w1',
			session_id: '',
			created_at: 3,
			edited: false,
			thread_id: null,
			reactions: [],
			state: 'ready',
			body: {
				text: 'built',
				format: 'markdown',
				reply_to: null,
				silent: true,
				verification: 'currentVerified',
				attachments: [],
				sticker: null,
				webhook: { id: 'w1', name: 'Builds' }
			}
		});
		expect(m.webhook).toBe('Builds');
		expect(m.content).toBe('built');
	});

	it('maps a message request', () => {
		const r = toDmRequest({
			id: 'q1',
			from: BOB,
			host: 'chat.example',
			channel_id: 'd1',
			channel_type: 'dm',
			created_at: 9,
			ignored: false,
			display_name: null,
			avatar: null,
			message: { text: 'hi there', sent_at: 8, signature_checked: true }
		});
		expect(r).toEqual({
			id: 'q1',
			from: BOB,
			conversationId: 'd1',
			name: 'bob',
			text: 'hi there',
			ignored: false,
			createdAt: 9
		});
	});

	it('names the server of a request whose DM is not on the sender’s', () => {
		const item = {
			id: 'q1',
			from: BOB,
			channel_id: 'd1',
			channel_type: 'group_dm' as const,
			created_at: 9,
			ignored: false,
			display_name: null,
			avatar: null,
			message: null
		};
		expect(toDmRequest({ ...item, host: 'third.example' }).server).toBe('third.example');
		expect(toDmRequest({ ...item, host: BOB.split('@')[1] }).server).toBeUndefined();
	});

	it('maps a sign-in notice like the desktop', () => {
		const n = toSignIn({
			session_id: 's2',
			client_hint: null,
			sign_in_method: 'oidc',
			approver_session: null,
			signed_in_at: 7,
			approved: false
		});
		expect(n).toEqual({ session: 's2', device: 'Unknown device', method: 'oidc', at: 7, approved: false });
	});
});

describe('events', () => {
	// Desktop `live.rs`: `PinAdded` and `PinRemoved` both become `PinsChanged`.
	it('a pin changing names the channel', () => {
		expect(toEvents({ type: 'participantsChanged', channel_id: 'd1' }, me)).toEqual([{ type: 'participants.changed', conversationId: 'd1' }]);
		const refused = { type: 'deviceRefused' as const, host: 'a', group_id: 'g', fid: BOB, session_id: 's' };
		expect(toEvents({ ...refused, reason: 'not_in_dm', call: 'd1', channel_ids: ['d1'] }, me)).toEqual([
			{ type: 'signin.refused', userId: BOB, mine: false, reason: 'not_in_dm', inCall: true, conversations: ['d1'] }
		]);
		expect(toEvents({ ...refused, reason: 'not_member', call: null, channel_ids: [] }, me)).toEqual([
			{ type: 'signin.refused', userId: BOB, mine: false, reason: 'not_member', inCall: false, conversations: [] }
		]);
		expect(toEvents({ type: 'pinsChanged', channel_id: 'ch1' }, me)).toEqual([{ type: 'pins.changed', conversationId: 'ch1' }]);
		expect(toEvents({ type: 'readReceipt', channel_id: 'c', fid: 'bob', last_read_id: 'm1', read_at: 7 }, me)).toEqual([{ type: 'receipt', conversationId: 'c', userId: 'bob', upTo: 'm1', at: 7 }]);
		expect(toEvents({ type: 'readReceipt', channel_id: 'c', fid: me.fid, last_read_id: 'm1', read_at: 7 }, me)).toEqual([]);
		expect(toEvents({ type: 'notificationSettingsUpdated', scope: 'channel', id: 'c', community_id: 'g', level: 'none', muted_until: null }, me)).toEqual([
			{ type: 'notif.changed', scope: 'channel', id: 'c', level: 'none', mutedUntil: null }
		]);
		expect(
			toEvents({ type: 'spacesUpdated', items: [{ key: 'h/a', host: 'h', kind: 'community', id: 'a', position: 0, pinned: ['x'] }] }, me)
		).toEqual([{ type: 'rail.changed', layout: [{ community: 'a' }], pins: { a: ['x'] } }]);
		expect(toEvents({ type: 'expressionsChanged', community_id: 'g1' }, me)).toEqual([{ type: 'expressions.changed', communityId: 'g1' }]);
	});

	// Desktop `live.rs` `apply_ready`: the presences of the ready dispatch are who is online at start.
	it('the ready dispatch gives the presences of the others, not of this account', () => {
		const ready = { type: 'ready' as const, host: 'a.example', presences: [{ fid: BOB, status: 'online' }, { fid: ME, status: 'offline' }, { fid: 'eve@x', status: 'weird' }] };
		expect(toEvents(ready, { fid: ME, sessionId: 's' })).toEqual([
			{ type: 'presence', userId: BOB, presence: 'online' },
			{ type: 'status', userId: BOB, status: { custom: null, activity: null } },
			{ type: 'presence', userId: 'eve@x', presence: 'offline' },
			{ type: 'status', userId: 'eve@x', status: { custom: null, activity: null } }
		]);
	});

	const me = { fid: ME, sessionId: 'me-session' };

	it('a community emoji of a status keeps the host it is from, and one that names no community is only its name', () => {
		const id = '01J8ZQ4X9K7M3N5P2R6S8T0V1W';
		const status = (community_id: string) => ({ custom: { emoji: { custom: { community_id, id, name: 'dog' } } }, activity: null });
		const of = (community_id: string) => {
			const s = status(community_id);
			const events = toEvents({ type: 'presence', fid: BOB, status: 'online', host: 'b.example', custom_status: s.custom, activity: null }, me);
			return events[1] && 'status' in events[1] ? (events[1] as { status: unknown }).status : undefined;
		};
		expect(of(id)).toEqual({ custom: { emoji: { custom: { communityId: id, id, name: 'dog', host: 'b.example' } }, text: '' }, activity: null });
		expect(of('evil.example')).toEqual({ custom: { emoji: { unicode: ':dog:' }, text: '' }, activity: null });
		const ready = toEvents({ type: 'ready', host: 'b.example', presences: [{ fid: BOB, status: 'online', host: 'c.example', custom_status: status(id).custom }] }, me);
		expect(JSON.stringify(ready)).toContain('"host":"c.example"');
	});

	it('turns new and decrypted messages into created messages (replaced by id)', () => {
		expect(toEvents({ type: 'messageCreated', message: wire() }, me)).toEqual([
			{ type: 'message.created', message: toMessage(wire()) }
		]);
		expect(toEvents({ type: 'messageDecrypted', message: wire() }, me)[0]).toMatchObject({ type: 'message.created', late: true });
		// My own message carries the name it was sent with, which finds the waiting copy.
		expect(toMessage({ ...wire(), author: ME, client_ref: 'ref' }, ME).nonce).toBe('ref');
		expect(toMessage({ ...wire(), author: 'other@x', client_ref: 'ref' }, ME).nonce).toBeUndefined();
	});

	it('marks a message of a device that is not approved, or could not be checked', () => {
		const judged = (verification: string) => ({ ...wire(), body: { ...wire().body!, verification } });
		expect(toMessage(judged('unapproved')).device).toBe('unapproved');
		expect(toMessage(judged('approvalUnanswered')).device).toBe('unchecked');
		// Nothing is said while the answer is awaited, nor of a device signed out later.
		for (const fine of ['approvalPending', 'currentVerified', 'historicallyVerified', 'revokedAfter']) {
			expect(toMessage(judged(fine))).not.toHaveProperty('device');
		}
		const checked = (verification: string) =>
			toEvents({ type: 'senderChecked', channel_id: 'ch1', message_id: 'm1', verification }, me);
		expect(checked('unapproved')).toEqual([
			{ type: 'message.checked', conversationId: 'ch1', messageId: 'm1', device: 'unapproved' }
		]);
		expect(checked('currentVerified')).toEqual([
			{ type: 'message.checked', conversationId: 'ch1', messageId: 'm1', device: undefined }
		]);
		const body = { ...wire().body!, text: 'changed', verification: 'unapproved' };
		expect(toEvents({ type: 'messageUpdated', channel_id: 'ch1', message_id: 'm1', author: 'a@x', body }, me)[0]).toMatchObject({
			device: 'unapproved'
		});
	});

	it('maps edits (an unreadable edit is left out, as on the desktop) and deletions', () => {
		const body = { ...wire().body!, text: 'changed' };
		expect(toEvents({ type: 'messageUpdated', channel_id: 'ch1', message_id: 'm1', author: 'a@x', body }, me)).toEqual([
			{ type: 'message.edited', conversationId: 'ch1', messageId: 'm1', authorId: 'a@x', content: 'changed' }
		]);
		expect(toEvents({ type: 'messageUpdated', channel_id: 'ch1', message_id: 'm1', author: 'a@x', body: null }, me)).toEqual([]);
		expect(toEvents({ type: 'messageDeleted', channel_id: 'ch1', id: 'm1' }, me)).toEqual([
			{ type: 'message.deleted', conversationId: 'ch1', messageId: 'm1' }
		]);
	});

	it('maps communities, channels and DMs', () => {
		const view: W.CommunityView = {
			community: { id: 'g1', name: 'Friends', owner: ME },
			channels: [{ id: 'c1', type: 'text', name: 'general', position: 0 }]
		};
		const [created] = toEvents({ type: 'communityCreated', community: view }, me);
		expect(created).toMatchObject({ type: 'community.created', community: { id: 'g1' } });
		expect(toEvents({ type: 'communityRemoved', community_id: 'g1', reason: 'kicked' }, me)).toEqual([
			{ type: 'community.removed', communityId: 'g1', reason: 'kicked' }
		]);
		const [ch] = toEvents(
			{ type: 'channelCreated', channel: { id: 'c2', type: 'text', community_id: 'g1', name: 'x', position: 1 } },
			me
		);
		expect(ch).toMatchObject({ type: 'channel.created', channel: { id: 'c2', communityId: 'g1' } });
		expect(
			toEvents({ type: 'channelCreated', channel: { id: 'k', type: 'category', community_id: 'g1' } }, me)
		).toEqual([{ type: 'community.changed', communityId: 'g1' }]);
		expect(toEvents({ type: 'channelDeleted', id: 'c2', community_id: 'g1' }, me)).toEqual([
			{ type: 'channel.deleted', communityId: 'g1', channelId: 'c2' },
			{ type: 'community.changed', communityId: 'g1' }
		]);
		expect(toEvents({ type: 'communityChanged', community_id: 'g1' }, me)).toEqual([{ type: 'community.changed', communityId: 'g1' }]);
		// Someone joins or leaves: the member list loads again (desktop `real/live.rs`).
		const member = { community_id: 'g1', fid: BOB, roles: [], nick: null } as never;
		expect(toEvents({ type: 'memberJoined', member }, me)).toEqual([{ type: 'community.changed', communityId: 'g1' }]);
		expect(toEvents({ type: 'memberRemoved', community_id: 'g1', fid: BOB }, me)).toEqual([{ type: 'community.changed', communityId: 'g1' }]);
		const [dm] = toEvents({ type: 'dmCreated', channel: { id: 'd1', type: 'dm', recipients: [ME, BOB] } }, me);
		expect(dm).toMatchObject({ type: 'conversation.created', conversation: { id: 'd1' } });
	});

	it('maps the approval events like the desktop', () => {
		expect(toEvents({ type: 'approvalNeeded' }, me)).toEqual([{ type: 'approval.changed', approval: 'waiting' }]);
		expect(toEvents({ type: 'verificationCode', session_id: 'me-session', code: '123456' }, me)).toEqual([
			{ type: 'approval.code', code: '123456' }
		]);
		expect(toEvents({ type: 'verificationCode', session_id: 'other', code: '1' }, me)).toEqual([]);
		expect(toEvents({ type: 'deviceApproved', session_id: 'me-session' }, me)).toEqual([
			{ type: 'approval.changed', approval: 'approved' },
			{ type: 'signin.approved', session: 'me-session' }
		]);
		expect(toEvents({ type: 'deviceApproved', session_id: 's2' }, me)).toEqual([
			{ type: 'signin.approved', session: 's2' }
		]);
		const [n] = toEvents(
			{
				type: 'newSignIn',
				sign_in: {
					session_id: 's2',
					client_hint: 'Phone',
					sign_in_method: 'oidc',
					approver_session: null,
					signed_in_at: 1,
					approved: false
				}
			},
			me
		);
		expect(n).toEqual({
			type: 'signin.new',
			notice: { session: 's2', device: 'Phone', method: 'oidc', at: 1, approved: false }
		});
	});

	it('says when who can read a channel may have changed', () => {
		const changed = { type: 'readers.changed' };
		expect(toEvents({ type: 'keysUpdated' }, me)).toEqual([changed]);
		expect(toEvents({ type: 'groupLeft', group_id: 'x' }, me)).toEqual([changed]);
		// The channel may name another group now.
		const channel = { id: 'c1', type: 'text', name: 'board', position: 0, community_id: 'g1' };
		expect(toEvents({ type: 'channelUpdated', channel }, me)).toContainEqual(changed);
	});

	it('maps the connection and leaves out what the app does not use', () => {
		expect(toEvents({ type: 'connected', host: 'a.example', home: true, resumed: false }, me)).toEqual([{ type: 'connection', connected: true, resumed: false, host: 'a.example', home: true }]);
		expect(toEvents({ type: 'disconnected', host: 'a.example', home: true, reason: 'x' }, me)).toEqual([{ type: 'connection', connected: false, host: 'a.example', home: true }]);
		expect(toEvents({ type: 'other', name: 'TYPING_START' }, me)).toEqual([]);
	});
});

describe('who has not accepted a DM yet', () => {
	it('is kept from the DM and follows its updates', () => {
		const channel = { id: 'd1', type: 'dm', recipients: [ME, BOB], created_at: 5 } as const;
		expect(toDm({ ...channel, recipients: [ME, BOB], pending_recipients: [BOB] }).pending).toEqual([BOB]);
		expect(toDm({ ...channel, recipients: [ME, BOB], pending_recipients: [] }).pending).toBeUndefined();
		const events = toEvents({ type: 'dmUpdated', channel: { ...channel, recipients: [ME, BOB] } }, { fid: ME, sessionId: 's' });
		expect(events).toEqual([]);
		const accepted = toEvents({ type: 'dmUpdated', channel: { ...channel, recipients: [ME, BOB], pending_recipients: [] } }, { fid: ME, sessionId: 's' });
		expect(accepted).toEqual([{ type: 'conversation.pending', conversationId: 'd1', pending: [] }]);
	});
});

describe('signed profiles', () => {
	const p = (more: Partial<W.Profile> = {}): W.Profile => ({
		fid: 'ann@x.example', display_name: 'Ann', avatar: 'a.h', bot: false, bio: 'Hi', banner: null, created_at: null,
		name_from_account: false, state: 'verified', problem: null, outdated: false, name_signed: true, to_confirm: null, ...more
	});

	it('the own values: a name from the account is not a chosen one', () => {
		expect(toOwnProfile(p({ name_from_account: true }))).toEqual({
			displayName: 'Ann', fields: { name: '', bio: 'Hi', avatar: 'a.h', banner: '' }, toConfirm: null, invalid: false, unsure: false
		});
	});

	it('what is to be confirmed is shown, also when the profile is invalid and when it is empty', () => {
		const got = toOwnProfile(p({ state: 'invalid', display_name: null, bio: null, avatar: null, to_confirm: { display_name: 'Thief', bio: '' } }));
		expect(got).toMatchObject({ displayName: 'Thief', invalid: true, fields: { name: 'Thief', bio: '', avatar: '', banner: '' }, toConfirm: { name: 'Thief', bio: '' } });
	});

	it('the card says in one line what is not right, and nothing of a profile that was never signed', () => {
		const old = 'Could not be checked just now. It may be an older version.';
		expect(profileNote(p({ outdated: true }))).toBe(old);
		expect(profileNote(p({ problem: 'no_answer' }))).toBe(old);
		expect(profileNote(p({ state: 'unchecked', problem: 'no_answer' }))).toBe('Could not be checked just now.');
		expect(profileNote(p({ state: 'unchecked', problem: 'in_future' }))).toBe('Could not be checked just now.');
		expect(profileNote(p({ state: 'unsigned', problem: 'signed_before' }))).toBe('This profile was signed before, but is not now.');
		expect(profileNote(p({ state: 'invalid', problem: 'bad_signature' }))).toBe('This profile is not right, so only the address is shown.');
		expect(profileNote(p({ state: 'unsigned', problem: null }))).toBeUndefined();
		expect(profileNote(p())).toBeUndefined();
	});
});

describe('read states', () => {
	it('name the newest message of what is unread', () => {
		const states = toReadStates([{ id: 'c', last_message_id: 'm2' }], []);
		expect(states).toEqual([{ conversationId: 'c', lastReadId: null, unread: 1, mentions: 0, newestId: 'm2' }]);
	});
});
