// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's `threads.rs` tests (the list, the events, the rename and the
// permissions; the panel is a conversation here, see `threads.svelte.ts`).
import { describe, expect, it } from 'vitest';
import type { Message, ThreadInfo } from '../backend/types';
import { canEditThread, isArchived, isUnread, PAGE_SIZE, renameEdit, replies, replyCount, Threads } from './threads.svelte';

const info = (id: string, activity: number): ThreadInfo => ({
	id,
	channelId: 'c',
	name: id,
	ownerId: 'ada',
	archived: false,
	locked: false,
	autoArchiveMinutes: 60,
	lastActivity: activity,
	messageCount: 0,
	createdAt: 0,
	mentionCount: 0
});
const msg = (id: string, thread: string, who: string, at: number): Message => ({
	id,
	conversationId: thread,
	authorId: who,
	content: 'hi',
	createdAt: at,
	reactions: [],
	attachments: [],
	delivery: 'sent'
});
const MIN = 60_000;

describe('threads', () => {
	it('auto archive is derived from inactivity', () => {
		const t = info('a', 0);
		expect(isArchived(t, 59 * MIN)).toBe(false);
		expect(isArchived(t, 61 * MIN)).toBe(true);
	});

	it('archived by a member counts even when recent', () => {
		expect(isArchived({ ...info('a', 100), archived: true }, 101)).toBe(true);
	});

	it('the list follows events', () => {
		const t = new Threads();
		t.setList('c', [info('a', 10), info('b', 20)]);
		expect(t.of('c').map((x) => x.id)).toEqual(['b', 'a']);
		t.upsertEvent(info('c', 30));
		expect(t.of('c').map((x) => x.id)).toEqual(['c', 'b', 'a']);
		t.upsertEvent({ ...info('a', 40), name: 'renamed' });
		expect(t.of('c')[0].name).toBe('renamed');
		t.remove('c', 'b');
		expect(t.of('c').map((x) => x.id)).toEqual(['a', 'c']);
		expect(t.active('c', 20 * MIN)).toHaveLength(2);
		expect(t.archived('c', 2000 * MIN)).toHaveLength(2);
	});

	it('an event keeps the read position', () => {
		const t = new Threads();
		t.setList('c', [{ ...info('a', 10), lastMessage: 'm2', lastRead: 'm2', mentionCount: 3 }]);
		t.upsertEvent({ ...info('a', 20), lastMessage: 'm3' });
		const a = t.get('c', 'a')!;
		expect(a.lastRead).toBe('m2');
		expect(a.mentionCount).toBe(3);
		expect(isUnread(a)).toBe(true);
	});

	it('a thread message updates the thread and marks it unread', () => {
		const t = new Threads();
		t.setList('c', [{ ...info('a', 10), lastMessage: 'm1', lastRead: 'm1', messageCount: 1 }]);
		expect(t.onMessage(msg('m2', 'a', 'bob', 50), 'me', false)).toBe(false);
		const a = t.get('c', 'a')!;
		expect(a.messageCount).toBe(2);
		expect(a.lastActivity).toBe(50);
		expect(isUnread(a)).toBe(true);
		expect(t.unreadIn('c')).toBe(1);
		// The same message again does not count twice.
		t.onMessage(msg('m2', 'a', 'bob', 50), 'me', false);
		expect(t.get('c', 'a')!.messageCount).toBe(2);
	});

	it('an open thread takes the message and is read', () => {
		const t = new Threads();
		t.setList('c', [{ ...info('a', 10), lastMessage: 'm1', lastRead: 'm1', messageCount: 1, mentionCount: 2 }]);
		expect(t.onMessage(msg('m2', 'a', 'bob', 50), 'me', true)).toBe(true);
		const a = t.get('c', 'a')!;
		expect(a.lastRead).toBe('m2');
		expect(a.mentionCount).toBe(0);
		expect(isUnread(a)).toBe(false);
	});

	it('my own message is not unread and the host is told', () => {
		const t = new Threads();
		t.setList('c', [{ ...info('a', 10), lastMessage: 'm1', lastRead: 'm1', messageCount: 1 }]);
		expect(t.onMessage(msg('m2', 'a', 'me', 50), 'me', false)).toBe(true);
		expect(isUnread(t.get('c', 'a')!)).toBe(false);
	});

	it('read state events clear the dot', () => {
		const t = new Threads();
		t.setList('c', [{ ...info('a', 10), lastMessage: 'm1', mentionCount: 1 }]);
		expect(t.unreadIn('c')).toBe(1);
		t.setRead('a', 'm1', 0);
		expect(t.unreadIn('c')).toBe(0);
		expect(t.get('c', 'a')!.mentionCount).toBe(0);
	});

	it('loading the open thread marks it read once', () => {
		const t = new Threads();
		t.setList('c', [{ ...info('a', 10), lastMessage: 'm2', lastRead: 'm1' }]);
		expect(t.markRead('a', 'm2')).toBe(true);
		expect(t.markRead('a', 'm2')).toBe(false);
	});

	it('the thread of a message is found', () => {
		const t = new Threads();
		t.setList('c', [{ ...info('a', 10), origin: 'm9' }, info('b', 5)]);
		expect(t.ofMessage('c', 'm9')?.id).toBe('a');
		expect(t.ofMessage('c', 'zzz')).toBeUndefined();
	});

	it('owner or manager may edit a thread', () => {
		expect(canEditThread('ada', 'ada', false)).toBe(true);
		expect(canEditThread('ada', 'bob', false)).toBe(false);
		expect(canEditThread('ada', 'bob', true)).toBe(true);
	});

	it('a rename is trimmed, changed and at most 100 characters', () => {
		expect(renameEdit('old', '  new  ')).toEqual({ name: 'new' });
		expect(renameEdit('old', 'old')).toBeNull();
		expect(renameEdit('old', '   ')).toBeNull();
		expect(renameEdit('old', 'x'.repeat(101))).toBeNull();
		expect(renameEdit('old', 'x'.repeat(100))).not.toBeNull();
	});

	it('counts replies as the desktop words them', () => {
		expect(replies(0)).toBe('No replies yet');
		expect(replies(1)).toBe('1 reply');
		expect(replies(3)).toBe('3 replies');
		expect(replyCount({ ...info('a', 0), messageCount: 3, origin: 'm' })).toBe(3);
		expect(replyCount({ ...info('a', 0), messageCount: 3 })).toBe(2);
	});
});

const many = (n: number, from: number) => Array.from({ length: n }, (_, i) => info(`t${from + i}`, 1000 - (from + i)));

describe('thread pages', () => {
	it('a full page leaves a cursor and a short one does not', () => {
		const t = new Threads();
		t.setList('c', many(PAGE_SIZE, 0));
		expect(t.nextCursor('c')).toBe(1000 - (PAGE_SIZE - 1));
		t.append('c', many(3, PAGE_SIZE));
		expect(t.nextCursor('c')).toBeUndefined();
		expect(t.of('c')).toHaveLength(PAGE_SIZE + 3);
	});

	it('a page appended twice adds no duplicates', () => {
		const t = new Threads();
		t.setList('c', many(PAGE_SIZE, 0));
		t.append('c', many(PAGE_SIZE, PAGE_SIZE));
		t.append('c', many(PAGE_SIZE, PAGE_SIZE));
		expect(t.of('c')).toHaveLength(2 * PAGE_SIZE);
	});

	it('a newer event does not move the cursor', () => {
		const t = new Threads();
		t.setList('c', many(PAGE_SIZE, 0));
		const before = t.nextCursor('c');
		t.upsertEvent(info('new', 5000));
		expect(t.nextCursor('c')).toBe(before);
	});

	it('a list that arrives late keeps a thread added meanwhile', () => {
		const t = new Threads();
		t.upsertEvent(info('new', 5000));
		t.setList('c', [info('old', 1000)]);
		expect(t.of('c').map((x) => x.id).sort()).toEqual(['new', 'old']);
		t.remove('c', 'new');
		t.setList('c', [info('old', 1000)]);
		expect(t.of('c').map((x) => x.id)).toEqual(['old']);
	});
});
