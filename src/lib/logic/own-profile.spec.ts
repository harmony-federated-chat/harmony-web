// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { bioEdit, seenPicture, wholeSeen } from './own-profile';

describe('the own profile', () => {
	it('the bio field saves only a bio that was changed', () => {
		expect(bioEdit(null, 'Hi')).toBeNull();
		expect(bioEdit('Hi ', 'Hi')).toBeNull();
		expect(bioEdit('Yo', 'Hi')).toBe('Yo');
		expect(bioEdit('', 'Hi')).toBe('');
	});

	it('a picture counts as seen once it is on the screen; none is seen as none', () => {
		expect(seenPicture('', undefined)).toBe('');
		expect(seenPicture('a.h', 'blob:1')).toBe('a.h');
		expect(seenPicture('a.h', '')).toBeUndefined();
	});
});

describe('a screen with all of the profile', () => {
	const fields = { name: 'Ann', bio: '', avatar: 'a.h', banner: '' };
	it('tells of every field, and of a picture only once it is loaded', () => {
		expect(wholeSeen(fields, undefined, undefined)).toEqual({ name: 'Ann', bio: '', banner: '' });
		expect(wholeSeen(fields, 'blob:a', undefined)).toEqual({ name: 'Ann', bio: '', avatar: 'a.h', banner: '' });
	});
});
