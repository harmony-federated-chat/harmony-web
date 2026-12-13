// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { groupTimeline } from './grouping';
import { msg } from './fixtures';

const t = (h: number, m = 0, day = 10) => new Date(2026, 5, day, h, m).getTime();

describe('groupTimeline', () => {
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
