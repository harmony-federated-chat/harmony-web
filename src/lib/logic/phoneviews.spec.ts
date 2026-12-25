// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { communityThreads, markParts, searchMessages, snippet, whenLabel } from './phoneviews';
import type { Message, ThreadInfo } from '../backend/types';

const thread = (id: string, channelId: string, lastActivity: number, extra: Partial<ThreadInfo> = {}): ThreadInfo => ({
	id, channelId, name: id, ownerId: 'u', archived: false, locked: false, autoArchiveMinutes: 1440,
	lastActivity, messageCount: 0, createdAt: 1, mentionCount: 0, ...extra
});
const msg = (id: string, content: string, createdAt: number): Message => ({
	id, conversationId: 'c', authorId: 'u', content, createdAt, reactions: [], attachments: [], delivery: 'sent'
});

describe('communityThreads', () => {
	it('lists the active threads of the channels, newest activity first, with the channel name', () => {
		const out = communityThreads(
			[{ id: 'a', name: 'general' }, { id: 'b', name: 'music' }],
			(c) => (c === 'a' ? [thread('t1', 'a', 10), thread('t3', 'a', 5, { archived: true })] : [thread('t2', 'b', 20)]),
			(t) => t.archived
		);
		expect(out.map((e) => [e.thread.id, e.channelName])).toEqual([['t2', 'music'], ['t1', 'general']]);
	});
});

describe('searchMessages', () => {
	const convs = [
		{ id: 'c1', label: 'general', messages: [msg('m1', 'Hello World', 1), msg('m2', 'nothing', 2)] },
		{ id: 'c2', label: 'music', messages: [msg('m3', 'world music', 3)] }
	];
	it('finds messages by a case-insensitive part of the text, newest first', () => {
		expect(searchMessages(convs, 'WORLD').map((h) => h.message.id)).toEqual(['m3', 'm1']);
	});
	it('says where each hit is', () => {
		expect(searchMessages(convs, 'hello')[0]).toMatchObject({ conversationId: 'c1', label: 'general' });
	});
	it('finds nothing for a blank query and caps the list', () => {
		expect(searchMessages(convs, '  ')).toEqual([]);
		expect(searchMessages(convs, 'o', 1)).toHaveLength(1);
	});
	it('skips messages that are not sent', () => {
		const c = [{ id: 'c', label: 'x', messages: [{ ...msg('m', 'hello', 1), delivery: 'pending' as const }] }];
		expect(searchMessages(c, 'hello')).toEqual([]);
	});
});

describe('snippet', () => {
	it('keeps a short text and cuts a long one around the match', () => {
		expect(snippet('short', 'sh')).toBe('short');
		const long = 'x'.repeat(100) + 'needle' + 'y'.repeat(100);
		const s = snippet(long, 'needle');
		expect(s).toContain('needle');
		expect(s.length).toBeLessThan(110);
	});
});

describe('search results', () => {
	it('match what is shown, not what is stored', () => {
		const convs = [{ id: 'c', label: '#general', messages: [msg('m', 'ask <@ada@x.example>', 1)] }];
		const text = () => 'ask @Ada';
		expect(searchMessages(convs, 'ada@x', 50, text)).toEqual([]);
		expect(searchMessages(convs, '@ada', 50, text)[0].text).toBe('ask @Ada');
	});

	it('mark every occurrence of the word, as text', () => {
		expect(markParts('Soup and <b>SOUP</b>', ' soup ')).toEqual([
			{ text: 'Soup', mark: true },
			{ text: ' and <b>', mark: false },
			{ text: 'SOUP', mark: true },
			{ text: '</b>', mark: false }
		]);
		expect(markParts('a.b (c)', '.b (')).toEqual([{ text: 'a', mark: false }, { text: '.b (', mark: true }, { text: 'c)', mark: false }]);
		expect(markParts('plain', '')).toEqual([{ text: 'plain', mark: false }]);
	});

	it('say when: the time today, else the date', () => {
		const now = new Date(2026, 11, 25, 15, 0).getTime();
		const today = new Date(2026, 11, 25, 8, 5).getTime();
		const earlier = new Date(2026, 11, 24, 8, 5).getTime();
		expect(whenLabel(today, now)).toBe(new Date(today).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
		expect(whenLabel(earlier, now)).toBe(new Date(earlier).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }));
	});
});

describe('Greek capitals', () => {
	// The last sigma of a lowercased word has a shape of its own.
	const message = (content: string) => ({ id: 'm', content, createdAt: 1, delivery: 'sent' }) as Message;
	const find = (text: string, query: string) => searchMessages([{ id: 'c', label: 'x', messages: [message(text)] }], query);

	it('are found in the middle of a longer word, either way', () => {
		expect(find('ΟΔΟΣΑ', 'ΟΔΟΣ')).toHaveLength(1);
		expect(find('οδός οδος', 'ΟΔΟΣ')).toHaveLength(1);
		expect(find('οδοσ', 'οδος')).toHaveLength(1);
	});

	it('are cut around and marked', () => {
		const long = `${'α '.repeat(60)}ΟΔΟΣΑ ${'β '.repeat(60)}`;
		expect(snippet(long, 'ΟΔΟΣ')).toContain('ΟΔΟΣΑ');
		expect(markParts('ΟΔΟΣΑ', 'οδος').filter((p) => p.mark).map((p) => p.text)).toEqual(['ΟΔΟΣ']);
	});
});
