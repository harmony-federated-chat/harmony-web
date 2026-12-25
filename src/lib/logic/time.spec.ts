// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { clockTime, dateAndTime } from './time';

afterEach(() => vi.unstubAllGlobals());

const browser = (...languages: string[]) => vi.stubGlobal('navigator', { languages });
const at = new Date(2026, 11, 25, 9, 10).getTime();

describe('times', () => {
	it('follow the language of the browser and its 12 or 24 hour clock', () => {
		browser('en-US');
		expect(clockTime(at)).toMatch(/^9:10\sAM$/);
		browser('de-DE', 'en-US');
		expect(clockTime(at)).toBe('09:10');
		browser('en-US-u-hc-h23');
		expect(clockTime(at)).toBe('09:10');
	});

	it('say the date the same way', () => {
		browser('en-GB');
		expect(dateAndTime(at)).toContain('25 Dec 2026');
		expect(dateAndTime(at)).toContain('09:10');
	});

	it('are still said when the browser names a language that is none', () => {
		browser('C', 'en_US.UTF-8', 'en-US@posix', 'de-DE');
		expect(clockTime(at)).toBe('09:10');
		browser('C');
		expect(() => clockTime(at)).not.toThrow();
		expect(() => dateAndTime(at)).not.toThrow();
	});
});
