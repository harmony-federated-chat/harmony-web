// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { QUIET_MS, noteReadable, quietLeft } from './waiting';

describe('a message that waits for its keys', () => {
	it('is quiet for a while from when it was first seen, however often it is looked at', () => {
		expect(quietLeft('a', 1000)).toBe(QUIET_MS);
		expect(quietLeft('a', 3000)).toBe(QUIET_MS - 2000);
		expect(quietLeft('a', 1000 + QUIET_MS)).toBe(0);
		expect(quietLeft('a', 100_000)).toBe(0);
	});

	it('is forgotten once it can be read', () => {
		quietLeft('b', 0);
		noteReadable('b');
		expect(quietLeft('b', 100_000)).toBe(QUIET_MS);
	});
});
