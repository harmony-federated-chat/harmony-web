// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { MockBackend } from './mock';
import type { BackendEvent } from './types';

const make = () => new MockBackend({ latencyMs: 0, simulate: false });

describe('MockBackend', () => {
	it('is authenticated as a demo user with communities and DMs', async () => {
		const b = make();
		const auth = await b.getAuthStatus();
		expect(auth.authenticated).toBe(true);
		expect((await b.listCommunities()).length).toBeGreaterThanOrEqual(2);
		expect((await b.listDirectConversations()).conversations.length).toBeGreaterThanOrEqual(2);
	});

	it('lists categories and channels per community', async () => {
		const b = make();
		const [c] = await b.listCommunities();
		const { categories, channels } = await b.listChannels(c.id);
		expect(categories.length).toBeGreaterThan(0);
		expect(channels.every((ch) => ch.communityId === c.id)).toBe(true);
	});

	it('pages messages backwards', async () => {
		const b = make();
		const [c] = await b.listCommunities();
		const { channels } = await b.listChannels(c.id);
		const first = await b.getMessages(channels[0].id, { limit: 20 });
		expect(first.messages).toHaveLength(20);
		expect(first.hasMore).toBe(true);
		const older = await b.getMessages(channels[0].id, { limit: 20, before: first.messages[0].id });
		expect(older.messages.at(-1)!.createdAt).toBeLessThanOrEqual(first.messages[0].createdAt);
		expect(older.messages.some((m) => first.messages.some((f) => f.id === m.id))).toBe(false);
	});

	it('sends, edits, reacts and deletes with events', async () => {
		const b = make();
		const events: BackendEvent[] = [];
		b.subscribe((e) => events.push(e));
		const [c] = await b.listCommunities();
		const { channels } = await b.listChannels(c.id);
		const id = channels[0].id;
		const sent = await b.sendMessage(id, { content: 'hello', nonce: 'n1' });
		expect(sent).toMatchObject({ content: 'hello', nonce: 'n1', delivery: 'sent' });
		await b.editMessage(id, sent.id, 'hello!');
		await b.setReaction(id, sent.id, '👍', true);
		expect((await b.getMessages(id, { limit: 100 })).messages.at(-1)).toMatchObject({ content: 'hello!', reactions: [{ emoji: '👍' }] });
		await b.deleteMessage(id, sent.id);
		const page = await b.getMessages(id, { limit: 100 });
		expect(page.messages.find((m) => m.id === sent.id)).toBeUndefined();
		expect(events.map((e) => e.type)).toEqual([
			'message.created',
			'message.updated',
			'message.updated',
			'message.deleted'
		]);
	});

	it('creates communities, channels and invites', async () => {
		const b = make();
		const co = await b.createCommunity('Garden');
		const { channels } = await b.listChannels(co.id);
		expect(channels.map((c) => c.name)).toContain('general');
		const ch = await b.createChannel(co.id, 'plants', null);
		expect(ch.name).toBe('plants');
		const code = await b.createInvite(co.id);
		expect((await b.getInvite(code))?.communityName).toBe('Garden');
		expect(await b.getInvite('missing')).toBeNull();
	});

	it('signs out sessions but not the current one', async () => {
		const b = make();
		const sessions = await b.listSessions();
		const other = sessions.find((s) => !s.current)!;
		await b.signOutDevice(other);
		expect((await b.listSessions()).some((s) => s.id === other.id)).toBe(false);
		await expect(b.signOutDevice(sessions.find((s) => s.current)!)).rejects.toThrow();
	});

	it('keeps a key backup: passkeys and recovery codes added and removed', async () => {
		const b = make();
		expect((await b.backupStatus()).exists).toBe(false);
		const passkey = await b.addBackupPasskey();
		const code = await b.createRecoveryCode();
		expect(code).toMatch(/\w{4}-\w{4}/);
		expect(await b.backupStatus()).toMatchObject({ exists: true, hasPasskey: true, hasRecoveryCode: true, holdsKey: true });
		expect((await b.backupWrappers()).map((w) => w.kind)).toEqual(['passkey', 'recoveryCode']);
		await b.removeBackupWrapper(passkey.id);
		expect((await b.backupStatus()).hasPasskey).toBe(false);
		expect((await b.restoreWithRecoveryCode(code)).keys).toBeGreaterThanOrEqual(0);
		await expect(b.restoreWithRecoveryCode('WRONG')).rejects.toThrow();
		await b.deleteBackup();
		expect(await b.backupStatus()).toMatchObject({ exists: false, hasPasskey: false, hasRecoveryCode: false });
		expect(await b.backupWrappers()).toEqual([]);
	});

	it('tracks read state', async () => {
		const b = make();
		const states = await b.getReadStates();
		const unread = states.find((s) => s.unread > 0)!;
		expect(unread).toBeDefined();
		await b.markRead(unread.conversationId, 'x');
		const after = await b.getReadStates();
		expect(after.find((s) => s.conversationId === unread.conversationId)!.unread).toBe(0);
	});

	it('says who can read a private channel: not everybody of the community', async () => {
		const b = make();
		const channels = (await b.listChannels('co-hw')).channels;
		const hidden = channels.find((c) => c.private)!;
		const readers = (await b.channelReaders(hidden.id))!;
		expect(readers).toContain((await b.getAuthStatus()).user!.id);
		expect(readers.length).toBeLessThan((await b.listMembers('co-hw')).members.length);
		expect(await b.channelReaders('nothing')).toBeNull();
	});
});

describe('MockBackend: signing out and losing devices', () => {
	const others = async (b: MockBackend) => (await b.listSessions()).filter((s) => !s.current);

	it('lists what was approved through a lost device, an ended one too', async () => {
		const b = make();
		const [desktop] = await others(b);
		const approved = await b.approvedThrough([desktop.sessionId!]);
		const listed = (await b.listSessions()).map((s) => s.sessionId);
		expect(approved.length).toBe(2);
		expect(approved.some((a) => !listed.includes(a.sessionId))).toBe(true);
	});

	it('signs out what is not kept, and the backup then needs a new way', async () => {
		const b = make();
		await b.createRecoveryCode();
		const [desktop, phone] = await others(b);
		const report = await b.reportLost([desktop.sessionId!], [phone.sessionId!]);
		expect(report.sessions).toContain(desktop.sessionId);
		expect(report.sessions).not.toContain(phone.sessionId);
		expect(report.backup).toBe('needs_new_way');
		expect(await b.backupStatus()).toMatchObject({ needsNewWay: true, exists: false, old: [{ hasRecoveryCode: true }] });
		await b.createRecoveryCode();
		expect((await b.backupStatus()).needsNewWay).toBe(false);
	});

	it('can show a sign-out from elsewhere, in the two steps it comes in', async () => {
		const b = make();
		const got: BackendEvent[] = [];
		b.subscribe((e) => got.push(e));
		b.mockSignedOut({ name: 'Phone', at: 1, reason: 'signed_out' });
		expect(got.map((e) => e.type)).toEqual(['session.ended', 'signed.out']);
		expect(await b.signedOutBy()).toMatchObject({ name: 'Phone' });
	});
});

describe('mock signed profiles', () => {
	it('has each state of another profile', async () => {
		const b = new MockBackend({ latencyMs: 0, simulate: false });
		expect((await b.profileOf('u-cy', {})).note).toBeUndefined();
		b.mockProfile('u-cy', 'doubt');
		expect((await b.profileOf('u-cy', {})).note).toContain('older version');
		b.mockProfile('u-cy', 'invalid');
		expect(await b.profileOf('u-cy', {})).toMatchObject({ hasAvatar: false, hasBanner: false, user: { displayName: 'cy' } });
		expect(await b.loadPicture({ user: 'u-cy' })).toBeNull();
	});
});
