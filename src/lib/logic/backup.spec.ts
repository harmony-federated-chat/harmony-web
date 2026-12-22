// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { restoredText } from './backup';

describe('what restoring a backup says', () => {
	it('counts the keys and names the ones that could not be opened', () => {
		expect(restoredText({ keys: 1, skipped: 0 })).toBe('Restored 1 key.');
		expect(restoredText({ keys: 4, skipped: 1 })).toBe(
			'Restored 4 keys. 1 part of the backup could not be opened, so some older messages may stay unreadable.'
		);
		expect(restoredText({ keys: 0, skipped: 3 })).toBe(
			'Restored 0 keys. 3 parts of the backup could not be opened, so some older messages may stay unreadable.'
		);
	});
});
