// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's `app/profile.rs` and `picker.rs` tests.
import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES, bioText, checkImage, dateText } from './profile';

const file = (type: string, size: number, name = 'p.png') => ({ type, size, name }) as File;

describe('profile helpers', () => {
	it('a bio keeps its lines but not the trailing newline', () => {
		expect(bioText('Hi\n\n**me**\n')).toBe('Hi\n\n**me**');
		expect(bioText('  \n')).toBe('');
	});

	it('a picture is a PNG, JPEG or WebP of at most 2 MB', () => {
		expect(checkImage(file('image/png', 1000))).toBeNull();
		expect(checkImage(file('image/webp', MAX_IMAGE_BYTES))).toBeNull();
		expect(checkImage(file('image/png', MAX_IMAGE_BYTES + 1, 'big.png'))).toBe('big.png is larger than 2 MB, the most a picture can be.');
		expect(checkImage(file('image/gif', 10, 'a.gif'))).toBe('a.gif is not a PNG, JPEG or WebP picture.');
	});

	it('a date is written year-month-day in the local time zone', () => {
		expect(dateText(Date.UTC(2026, 11, 31, 23, 30), 0)).toBe('2026-12-31');
		expect(dateText(Date.UTC(2026, 11, 31, 23, 30), 60)).toBe('2027-01-01');
	});
});
