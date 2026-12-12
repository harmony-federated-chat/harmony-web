// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { shouldNotify, type NotifyInput } from './notify';

const base: NotifyInput = { permission: 'granted', own: false, level: 'all', muted: false, mention: false, watching: false };

describe('browser notifications', () => {
	it('need the permission', () => {
		expect(shouldNotify(base)).toBe(true);
		expect(shouldNotify({ ...base, permission: 'default' })).toBe(false);
		expect(shouldNotify({ ...base, permission: 'denied' })).toBe(false);
		expect(shouldNotify({ ...base, permission: 'unsupported' })).toBe(false);
	});

	it('never for the own messages or the conversation being watched', () => {
		expect(shouldNotify({ ...base, own: true })).toBe(false);
		expect(shouldNotify({ ...base, watching: true })).toBe(false);
	});

	it('a muted scope is silent, mention or not', () => {
		expect(shouldNotify({ ...base, muted: true, mention: true })).toBe(false);
	});

	it('the level decides: all, mentions only, nothing', () => {
		expect(shouldNotify({ ...base, level: 'mentions' })).toBe(false);
		expect(shouldNotify({ ...base, level: 'mentions', mention: true })).toBe(true);
		expect(shouldNotify({ ...base, level: 'none', mention: true })).toBe(false);
	});
});
