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

	// Desktop `mentions_user`: `<@fid>`, `@everyone`, or a role the user has; not in code.
	it('counts mentions of the user, of everyone and of a role the user has', () => {
		const count = (content: string, selfRoles: string[] = []) =>
			applyIncoming({}, msg('m', { content }), { activeId: null, selfId: 'me', selfRoles }).c1;
		expect(count('see <@me>')).toMatchObject({ unread: 1, mentions: 1 });
		expect(count('see <@bob>')).toMatchObject({ unread: 1, mentions: 0 });
		expect(count('@everyone meeting')).toMatchObject({ mentions: 1 });
		expect(count('hey <@&r1>', ['r1'])).toMatchObject({ mentions: 1 });
		expect(count('hey <@&r2>', ['r1'])).toMatchObject({ mentions: 0 });
		expect(count('hey `<@me>`')).toMatchObject({ mentions: 0 });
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
