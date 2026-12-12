// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { PictureCache } from './pictures';

// Ported from the desktop's images.rs tests (ImageCache).
describe('PictureCache', () => {
	it('a picture is fetched once and then kept', () => {
		const c = new PictureCache();
		expect(c.get('a')).toBeUndefined();
		expect(c.request('a')).toBe(true);
		expect(c.request('a')).toBe(false);
		expect(c.get('a')).toBeUndefined();
		c.loaded('a', 'blob:a');
		expect(c.get('a')).toBe('blob:a');
		expect(c.request('a')).toBe(false);
	});

	it('a failure shows letters and is not retried in a loop', () => {
		const c = new PictureCache();
		expect(c.request('a')).toBe(true);
		c.loaded('a', null);
		expect(c.get('a')).toBeUndefined();
		expect(c.request('a')).toBe(false);
		c.retryFailed();
		expect(c.request('a')).toBe(true);
	});

	it('a new key is fetched again', () => {
		const c = new PictureCache();
		c.request('old');
		c.loaded('old', 'blob:o');
		expect(c.request('new')).toBe(true);
	});
});
