// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { bioEdit, seenPicture } from './own-profile';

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
