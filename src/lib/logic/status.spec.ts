// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `status.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import { type StatusEmoji, type UserStatus, emptyForm, expiryAt, formFromStatus, pickedEmoji, statusLine, statusParts, toStatus } from './status';

const NOW = 1_700_000_000_000; // 2023-11-14 22:13:20 UTC
const DAY = 86_400_000;

describe('status expiry', () => {
	it('durations', () => {
		expect(expiryAt('30m', NOW, 0)).toBe(NOW + 1_800_000);
		expect(expiryAt('1h', NOW, 0)).toBe(NOW + 3_600_000);
		expect(expiryAt('4h', NOW, 0)).toBe(NOW + 14_400_000);
		expect(expiryAt('never', NOW, 0)).toBeUndefined();
	});

	it('"today" is local midnight', () => {
		expect(expiryAt('today', NOW, 0)).toBe(NOW + 6_400_000);
		const t = expiryAt('today', NOW, 120)!;
		expect(t).toBe(NOW + 86_400_000 - 800_000);
		expect(expiryAt('today', NOW, -300)).toBe(NOW + 24_400_000);
		expect(t > NOW && t - NOW <= 7 * DAY).toBe(true);
	});
});

describe('status line', () => {
	const activity = { kind: 'playing', text: 'Chess' } as const;

	it('an expired custom status is hidden but the activity stays', () => {
		const s: UserStatus = { custom: { text: 'Lunch', expiresAt: NOW + 1000 }, activity };
		expect(statusLine(s, NOW)).toBe('Lunch');
		expect(statusLine(s, NOW + 1000)).toBe('Playing Chess');
	});

	it('has the emoji, then the text', () => {
		const mk = (emoji: StatusEmoji, text: string): UserStatus => ({
			custom: { emoji, text },
			activity: null
		});
		const smile = { unicode: '🙂' };
		expect(statusLine(mk(smile, 'Hi'), NOW)).toBe('🙂 Hi');
		expect(statusLine(mk(smile, ''), NOW)).toBe('🙂');
		expect(statusLine(mk({ custom: { communityId: 'c', id: 'i', name: 'party' } }, 'on'), NOW)).toBe(':party: on');
		expect(statusLine({ custom: null, activity: null }, NOW)).toBeNull();
	});
});

describe('status form', () => {
	it('becomes a status', () => {
		const s = toStatus(
			{ ...emptyForm(), emoji: { unicode: '🙂' }, text: '  Out  ', expiry: '1h', kind: 'working_on', activityText: ' Harmony ' },
			NOW,
			0
		);
		if ('error' in s) throw new Error(s.error);
		expect(s.custom).toEqual({ emoji: { unicode: '🙂' }, text: 'Out', expiresAt: NOW + 3_600_000 });
		expect(s.activity).toEqual({ kind: 'working_on', text: 'Harmony' });
	});

	it('an empty form clears, only an emoji is a status, bad forms fail', () => {
		expect(toStatus(emptyForm(), NOW, 0)).toEqual({ custom: null, activity: null });
		const e = toStatus({ ...emptyForm(), emoji: { unicode: '🙂' } }, NOW, 0);
		expect('custom' in e && e.custom !== null).toBe(true);
		expect('error' in toStatus({ ...emptyForm(), text: 'x'.repeat(129) }, NOW, 0)).toBe(true);
		expect('error' in toStatus({ ...emptyForm(), kind: 'playing' }, NOW, 0)).toBe(true);
	});

	it('the form of an existing status round-trips', () => {
		const s: UserStatus = { custom: { text: 'Hi', expiresAt: NOW }, activity: { kind: 'watching', text: 'TV' } };
		const f = formFromStatus(s);
		expect(f.text).toBe('Hi');
		expect(f.kind).toBe('watching');
		const back = toStatus(f, NOW, 0);
		expect('activity' in back && back.activity).toEqual(s.activity);
	});
});

describe('community emoji in a status', () => {
	const party = { custom: { communityId: 'c2', id: 'e2', name: 'party' } };

	it('the line is an emoji and a text, and plain text says :name:', () => {
		const s = { custom: { emoji: party, text: 'on' }, activity: null };
		expect(statusParts(s, NOW)).toEqual({ emoji: party, text: 'on' });
		expect(statusLine(s, NOW)).toBe(':party: on');
		expect(statusParts({ custom: null, activity: { kind: 'playing', text: 'Chess' } }, NOW)).toEqual({ emoji: null, text: 'Playing Chess' });
		expect(statusParts({ custom: null, activity: null }, NOW)).toBeNull();
	});

	it("a picked emoji is saved with its own community, not the open one", () => {
		const groups = [
			{ communityId: 'c1', emoji: [{ id: 'e1' }] },
			{ communityId: 'c2', emoji: [{ id: 'e2' }] }
		];
		expect(pickedEmoji('<:party:e2>', groups)).toEqual(party);
		expect(pickedEmoji('🙂', groups)).toEqual({ unicode: '🙂' });
	});
});
