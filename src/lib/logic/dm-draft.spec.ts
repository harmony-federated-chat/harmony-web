// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The draft DM of the desktop (`backend.rs` `DRAFT_PREFIX`, `app/composer.rs` tests), for the web.
import { describe, expect, it } from 'vitest';
import { draftOf, draftPeer, isDraft, requestNote } from './dm-draft';

describe('a draft DM', () => {
	it('is a conversation with someone new that exists only until the first message', () => {
		const d = draftOf('me@x.org', 'bob@x.org', 5);
		expect(d).toMatchObject({ kind: 'dm', memberIds: ['me@x.org', 'bob@x.org'], draft: true, lastMessageAt: 5 });
		expect(isDraft(d.id)).toBe(true);
		expect(draftPeer(d.id)).toBe('bob@x.org');
		expect(isDraft('01HABC')).toBe(false);
		expect(draftPeer('01HABC')).toBeNull();
	});
});

describe('what the sender is told while a message request waits', () => {
	it('names who has not accepted, and nothing once all have', () => {
		expect(requestNote([])).toBeNull();
		expect(requestNote(['Oskar'])).toBe('Oskar sees this as a request until they accept');
		expect(requestNote(['Oskar', 'Per'])).toBe('Oskar and Per see this as a request until they accept');
		expect(requestNote(['Oskar', 'Per', 'Liv'])).toBe('Oskar, Per and Liv see this as a request until they accept');
	});
});
