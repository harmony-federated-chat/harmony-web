// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { applyIncoming, markReadState, sumUnread } from './unread';
import { msg } from './fixtures';
import type { ReadState } from '../backend/types';

const rs = (conversationId: string, unread = 0, mentions = 0): ReadState => ({
	conversationId,
	lastReadId: null,
	unread,
	mentions
});

describe('unread', () => {
	it('counts an incoming message in an inactive conversation', () => {
		const next = applyIncoming({ c1: rs('c1', 1) }, msg('m'), { activeId: 'c2', selfId: 'me' });
		expect(next.c1.unread).toBe(2);
	});

	it('creates a state for an unknown conversation', () => {
		const next = applyIncoming({}, msg('m'), { activeId: null, selfId: 'me' });
		expect(next.c1.unread).toBe(1);
	});

	it('ignores the active conversation and own messages', () => {
		const a = applyIncoming({}, msg('m'), { activeId: 'c1', selfId: 'me' });
		expect(a.c1?.unread ?? 0).toBe(0);
		const b = applyIncoming({}, msg('m', { authorId: 'me' }), { activeId: null, selfId: 'me' });
		expect(b.c1?.unread ?? 0).toBe(0);
	});

	it('counts mentions of the user', () => {
		const next = applyIncoming({}, msg('m', { content: 'hey @me look' }), {
			activeId: null,
			selfId: 'me',
			selfNames: ['me']
		});
		expect(next.c1).toMatchObject({ unread: 1, mentions: 1 });
	});

	it('does not mutate its input', () => {
		const input = { c1: rs('c1', 1) };
		applyIncoming(input, msg('m'), { activeId: null, selfId: 'me' });
		expect(input.c1.unread).toBe(1);
	});

	it('marks read', () => {
		const next = markReadState({ c1: rs('c1', 4, 2) }, 'c1', 'm9');
		expect(next.c1).toEqual({ conversationId: 'c1', lastReadId: 'm9', unread: 0, mentions: 0 });
	});

	it('sums over a set of conversations', () => {
		const states = { a: rs('a', 2, 1), b: rs('b', 3, 0), c: rs('c', 9, 9) };
		expect(sumUnread(states, ['a', 'b', 'x'])).toEqual({ unread: 5, mentions: 1 });
	});
});
