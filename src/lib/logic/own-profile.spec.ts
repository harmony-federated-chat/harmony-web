// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { OwnProfile } from '../backend/types';
import { editValues, seenPicture } from './own-profile';

const own = (more: Partial<OwnProfile> = {}): OwnProfile => ({
	displayName: 'Ann',
	fields: { name: '', bio: 'Hi', avatar: 'a.h', banner: '' },
	toConfirm: null,
	invalid: false,
	unsure: false,
	...more
});

describe('the own profile', () => {
	it('an edit passes all four fields', () => {
		expect(editValues(own(), { bio: 'Yo' })).toEqual({ name: '', bio: 'Yo', avatar: 'a.h', banner: '' });
	});

	it('of an invalid one, what cannot be seen is left alone, what is asked about is passed', () => {
		const o = own({ invalid: true, fields: { name: 'Thief', bio: '', avatar: '', banner: '' }, toConfirm: { name: 'Thief', bio: '' } });
		expect(editValues(o, { banner: 'b.h' })).toEqual({ name: 'Thief', bio: '', banner: 'b.h' });
	});

	it('a picture counts as seen once it is on the screen; none is seen as none', () => {
		expect(seenPicture('', undefined)).toBe('');
		expect(seenPicture('a.h', 'blob:1')).toBe('a.h');
		expect(seenPicture('a.h', '')).toBeUndefined();
	});
});
