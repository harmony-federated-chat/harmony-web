// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { createPending, insertMessage, markFailed, reconcile, retryPending } from './optimistic';
import { msg } from './fixtures';

describe('optimistic send', () => {
	it('creates a pending message with a nonce', () => {
		const p = createPending({ nonce: 'n1', conversationId: 'c1', authorId: 'me', content: 'yo', now: 5 });
		expect(p).toMatchObject({ id: 'pending:n1', nonce: 'n1', delivery: 'pending', createdAt: 5 });
	});

	it('replaces the pending message with the confirmed one', () => {
		const pending = createPending({ nonce: 'n1', conversationId: 'c1', authorId: 'me', content: 'yo', now: 5 });
		const list = reconcile([msg('a', { createdAt: 1 }), pending], 'n1', msg('s1', { nonce: 'n1', createdAt: 6 }));
		expect(list.map((m) => m.id)).toEqual(['a', 's1']);
		expect(list[1].delivery).toBe('sent');
	});

	it('drops the pending message when the event already delivered the confirmed one', () => {
		const pending = createPending({ nonce: 'n1', conversationId: 'c1', authorId: 'me', content: 'yo', now: 5 });
		const withEvent = insertMessage([pending], msg('s1', { nonce: 'n1', createdAt: 6 }));
		expect(withEvent.map((m) => m.id)).toEqual(['s1']);
		const list = reconcile(withEvent, 'n1', msg('s1', { nonce: 'n1', createdAt: 6 }));
		expect(list.map((m) => m.id)).toEqual(['s1']);
	});

	it('marks a failed send and allows retry', () => {
		const pending = createPending({ nonce: 'n1', conversationId: 'c1', authorId: 'me', content: 'yo', now: 5 });
		const failed = markFailed([pending], 'n1');
		expect(failed[0].delivery).toBe('failed');
		expect(retryPending(failed, 'n1')[0].delivery).toBe('pending');
	});

	it('inserts incoming messages in time order and dedupes by id', () => {
		let list = [msg('a', { createdAt: 1 }), msg('c', { createdAt: 3 })];
		list = insertMessage(list, msg('b', { createdAt: 2 }));
		list = insertMessage(list, msg('b', { createdAt: 2, content: 'changed' }));
		expect(list.map((m) => m.id)).toEqual(['a', 'b', 'c']);
		expect(list[1].content).toBe('changed');
	});
});
