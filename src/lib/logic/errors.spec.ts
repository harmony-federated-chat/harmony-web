// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { isDenied, plainText, redact, toastMs, toastBottom } from './errors';

const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {});
const err = (message: string, extra: object = {}) => Object.assign(new Error(message), extra);

describe('plainText', () => {
	it('says a refusal without codes or names of permissions', () => {
		quiet();
		for (const e of [
			err('MissingPermission (403): missing permission PIN_MESSAGES'),
			err('You do not have the permission for this (pin messages).', { status: 403 }),
			err('The server refused this (403).', { status: 403 }),
			err('something', { code: 'MISSING_PERMISSION' })
		]) {
			expect(isDenied(e)).toBe(true);
			expect(plainText(e)).toBe('You may not do that here.');
		}
	});

	it('keeps what a person needs, and drops the code and the status', () => {
		quiet();
		expect(plainText(err('Other("SOMETHING") (500): the file a.png is too large', { status: 500 }))).toBe('the file a.png is too large');
		expect(plainText(err('PayloadTooLarge (413): a.png is too large'))).toBe('a.png is too large');
		expect(plainText(err('The server refused this (418).', { status: 418 }))).toBe('The server refused this.');
		expect(plainText(err('You are timed out.', { status: 403 }))).toBe('You are timed out.');
		expect(plainText('plain words')).toBe('plain words');
	});

	it('writes the full error to the console, without content or keys', () => {
		const warn = quiet();
		warn.mockClear();
		plainText(err('MissingPermission (403): missing permission PIN_MESSAGES', { status: 403 }));
		expect(warn.mock.calls[0].join(' ')).toContain('MissingPermission (403): missing permission PIN_MESSAGES');
	});

	it('takes quoted values and long keys out of what is logged', () => {
		expect(redact('invalid type: string "my secret words", expected u32')).toBe('invalid type: string "…", expected u32');
		expect(redact(`bad key ${'Ab3'.repeat(15)} here`)).toBe('bad key … here');
	});
});

describe('toasts', () => {
	it('keeps errors longer', () => expect(toastMs('error')).toBeGreaterThan(toastMs('note')));

	it('stands above the highest field, or near the bottom without one', () => {
		expect(toastBottom(800, [])).toBe(24);
		expect(toastBottom(800, [700, 650])).toBe(158);
	});
});
