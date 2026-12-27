// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { DirectConversation } from '../backend/types';
import { blockedLine, isBlockedMessage, listedDms } from './blocks';
import { msg } from './fixtures';

const dm = (id: string, kind: 'dm' | 'group', ...others: string[]): DirectConversation => ({ id, kind, memberIds: ['me', ...others], lastMessageAt: 0 });

describe('what a block hides', () => {
	it('hides a message of a blocked person, never one\'s own or a webhook\'s', () => {
		expect(isBlockedMessage(msg('1', { authorId: 'x' }), ['x'], 'me')).toBe(true);
		expect(isBlockedMessage(msg('1', { authorId: 'y' }), ['x'], 'me')).toBe(false);
		expect(isBlockedMessage(msg('1', { authorId: 'me' }), ['me'], 'me')).toBe(false);
		expect(isBlockedMessage(msg('1', { authorId: 'x', webhook: 'Builds' }), ['x'], 'me')).toBe(false);
		expect(isBlockedMessage(msg('1', { authorId: 'x' }), [], 'me')).toBe(false);
	});

	it('takes a conversation of only the two off the list, not a group', () => {
		const dms = [dm('a', 'dm', 'x'), dm('b', 'dm', 'y'), dm('g', 'group', 'x'), dm('h', 'group', 'x', 'y')];
		expect(listedDms(dms, ['x'], 'me').map((d) => d.id)).toEqual(['b', 'g', 'h']);
		expect(listedDms(dms, [], 'me')).toHaveLength(4);
	});

	it('lists the conversation with the newest message first', () => {
		const at = (id: string, lastMessageAt: number) => ({ ...dm(id, 'dm', id), lastMessageAt });
		expect(listedDms([at('a', 2), at('b', 3), at('c', 1)], [], 'me').map((d) => d.id)).toEqual(['b', 'a', 'c']);
	});

	it('words one line, or how many in a row', () => {
		expect(blockedLine(1)).toBe('Message from somebody you blocked');
		expect(blockedLine(3)).toBe('3 messages from somebody you blocked');
	});
});
