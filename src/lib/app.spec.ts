// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { APP_NAME, TAGLINE } from './app';

describe('app metadata', () => {
	it('names the app Harmony', () => {
		expect(APP_NAME).toBe('Harmony');
	});

	it('has a one-sentence tagline', () => {
		expect(TAGLINE.endsWith('.')).toBe(true);
	});
});
