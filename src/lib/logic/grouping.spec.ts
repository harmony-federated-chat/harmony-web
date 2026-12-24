// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { groupTimeline, participantText } from './grouping';
import { msg } from './fixtures';

const t = (h: number, m = 0, day = 10) => new Date(2026, 5, day, h, m).getTime();

describe('groupTimeline', () => {
	it('puts hidden messages in a row into one line, whoever of them wrote', () => {
		const items = groupTimeline(
			[
				msg('1', { authorId: 'a', createdAt: t(10, 0) }),
				msg('2', { authorId: 'x', createdAt: t(10, 1) }),
				msg('3', { authorId: 'z', createdAt: t(10, 2) }),
				msg('4', { authorId: 'a', createdAt: t(10, 3) }),
				msg('5', { authorId: 'x', createdAt: t(10, 4) }),
				msg('6', { authorId: 'x', createdAt: t(10, 5, 11) })
			],
			undefined,
			[],
			(m) => m.authorId !== 'a'
		);
		expect(items.filter((i) => i.kind !== 'day').map((i) => (i.kind === 'call' ? '' : `${i.kind}:${i.messages.map((m) => m.id).join('')}`))).toEqual([
			'group:1',
			'blocked:23',
			'group:4',
			'blocked:5',
			'blocked:6'
		]);
	});

	it('groups consecutive messages of one author within the gap', () => {
		const items = groupTimeline([
			msg('1', { createdAt: t(10, 0) }),
			msg('2', { createdAt: t(10, 3) }),
			msg('3', { createdAt: t(10, 5) })
		]);
		const groups = items.filter((i) => i.kind === 'group');
		expect(groups).toHaveLength(1);
		expect(groups[0].messages.map((m) => m.id)).toEqual(['1', '2', '3']);
	});

	it('starts a new group when a webhook posts under another name', () => {
		const items = groupTimeline([
			msg('1', { createdAt: t(10, 0), webhook: 'Builds' }),
			msg('2', { createdAt: t(10, 1), webhook: 'Alerts' })
		]);
		expect(items.filter((i) => i.kind === 'group')).toHaveLength(2);
	});

	it('starts a new group when the author changes', () => {
		const items = groupTimeline([
			msg('1', { createdAt: t(10, 0) }),
			msg('2', { createdAt: t(10, 1), authorId: 'u2' }),
			msg('3', { createdAt: t(10, 2) })
		]);
		expect(items.filter((i) => i.kind === 'group')).toHaveLength(3);
	});

	it('starts a new group after the time gap', () => {
		const items = groupTimeline([
			msg('1', { createdAt: t(10, 0) }),
			msg('2', { createdAt: t(10, 30) })
		]);
		expect(items.filter((i) => i.kind === 'group')).toHaveLength(2);
	});

	it('starts a new group for a reply', () => {
		const items = groupTimeline([
			msg('1', { createdAt: t(10, 0) }),
			msg('2', { createdAt: t(10, 1), replyTo: '1' })
		]);
		expect(items.filter((i) => i.kind === 'group')).toHaveLength(2);
	});

	it('inserts a day separator at the start and between days', () => {
		const items = groupTimeline([
			msg('1', { createdAt: t(23, 59, 10) }),
			msg('2', { createdAt: t(0, 1, 11) })
		]);
		expect(items.map((i) => i.kind)).toEqual(['day', 'group', 'day', 'group']);
	});

	it('handles an empty list', () => {
		expect(groupTimeline([])).toEqual([]);
	});

	it('gives stable unique keys', () => {
		const items = groupTimeline([
			msg('1', { createdAt: t(10) }),
			msg('2', { createdAt: t(11) })
		]);
		expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
	});
});

describe('who came to a group DM and who left it', () => {
	const name = (f: string) => f.split('@')[0];

	it('is said in words', () => {
		const say = (added: string[], removed: string[]) => participantText({ at: 1, added, removed }, 'me@a', name);
		expect(say(['ada@a'], [])).toBe('ada was added to this chat.');
		expect(say(['ada@a', 'bob@a', 'me@a'], [])).toBe('ada, bob and you were added to this chat.');
		expect(say([], ['bob@a'])).toBe('bob is no longer in this chat.');
		expect(say([], ['me@a'])).toBe('You are no longer in this chat.');
		expect(say(['ada@a'], ['bob@a'])).toBe('ada was added to this chat. bob is no longer in this chat.');
	});

	it('is a line of its own between the messages', () => {
		const items = groupTimeline([msg('1', { createdAt: t(10, 0) }), msg('2', { createdAt: t(10, 2) })], undefined, [
			{ id: 'p', timestamp: t(10, 1), text: 'ada was added', people: true }
		]);
		expect(items.map((i) => i.kind)).toEqual(['day', 'group', 'call', 'group']);
		expect(items[2]).toMatchObject({ text: 'ada was added', people: true });
	});
});

describe('groupTimeline with call records', () => {
	it('puts a record between the messages by its time and splits the author group', () => {
		const items = groupTimeline(
			[msg('1', { createdAt: t(10, 0) }), msg('2', { createdAt: t(10, 6) })],
			undefined,
			[{ id: 'k1', timestamp: t(10, 3), text: 'Call, 2 minutes' }]
		);
		expect(items.map((i) => i.kind)).toEqual(['day', 'group', 'call', 'group']);
		const call = items[2];
		expect(call.kind === 'call' && call.text).toBe('Call, 2 minutes');
		expect(call.key).toBe('call:k1');
	});

	it('a record on its own day gets a day separator, and one before the first message sorts first', () => {
		const items = groupTimeline([msg('1', { createdAt: t(10, 0, 11) })], undefined, [{ id: 'k1', timestamp: t(9, 0, 10), text: 'x' }]);
		expect(items.map((i) => i.kind)).toEqual(['day', 'call', 'day', 'group']);
	});
});
