// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { TypingThrottle, TypingTracker, typingLabel } from './typing';

describe('TypingTracker', () => {
	it('lists users who typed within the timeout', () => {
		const t = new TypingTracker(5000);
		t.note('c1', 'u1', 1000);
		t.note('c1', 'u2', 2000);
		expect(t.who('c1', 3000)).toEqual(['u1', 'u2']);
	});

	it('expires users after the timeout', () => {
		const t = new TypingTracker(5000);
		t.note('c1', 'u1', 1000);
		t.note('c1', 'u2', 4000);
		expect(t.who('c1', 6500)).toEqual(['u2']);
		expect(t.who('c1', 10000)).toEqual([]);
	});

	it('refreshes on repeated typing and clears on message', () => {
		const t = new TypingTracker(5000);
		t.note('c1', 'u1', 1000);
		t.note('c1', 'u1', 5000);
		expect(t.who('c1', 9000)).toEqual(['u1']);
		t.clear('c1', 'u1');
		expect(t.who('c1', 9000)).toEqual([]);
	});

	it('keeps conversations apart and reports the next expiry', () => {
		const t = new TypingTracker(5000);
		t.note('c1', 'u1', 1000);
		t.note('c2', 'u2', 3000);
		expect(t.who('c2', 3500)).toEqual(['u2']);
		expect(t.nextExpiry(3500)).toBe(6000);
	});
});

describe('TypingThrottle', () => {
	it('sends at most once per interval per conversation', () => {
		const th = new TypingThrottle(3000);
		expect(th.shouldSend('c1', 0)).toBe(true);
		expect(th.shouldSend('c1', 1000)).toBe(false);
		expect(th.shouldSend('c2', 1000)).toBe(true);
		expect(th.shouldSend('c1', 3000)).toBe(true);
	});
});

describe('typingLabel', () => {
	it('formats names', () => {
		expect(typingLabel([])).toBe('');
		expect(typingLabel(['Ada'])).toBe('Ada is typing…');
		expect(typingLabel(['Ada', 'Bo'])).toBe('Ada and Bo are typing…');
		expect(typingLabel(['Ada', 'Bo', 'Cy'])).toBe('Ada, Bo and Cy are typing…');
		expect(typingLabel(['A', 'B', 'C', 'D'])).toBe('Several people are typing…');
	});
});
