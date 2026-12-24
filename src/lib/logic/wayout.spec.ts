// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { BackupStatus } from '../backend/types';
import { blockWords, leaveWords, logoutRisk, logoutWords, noBackupText, removedText } from './wayout';

const backup = (over: Partial<BackupStatus> = {}): BackupStatus => ({
	exists: false,
	hasPasskey: false,
	hasRecoveryCode: false,
	holdsKey: false,
	records: 0,
	needsNewWay: false,
	waitsForKey: false,
	foreign: false,
	old: [],
	...over
});
const code = backup({ exists: true, hasRecoveryCode: true });

describe('what logging out risks', () => {
	it('nothing with another approved device or a usable backup', () => {
		expect(logoutRisk(1, backup())).toBe('none');
		expect(logoutRisk(0, code)).toBe('none');
		expect(logoutRisk(null, code)).toBe('none');
		expect(logoutRisk(2, null)).toBe('none');
		expect(logoutRisk(0, backup({ exists: true, hasPasskey: true }))).toBe('none');
	});

	it('the messages on the only device without a way into a backup', () => {
		expect(logoutRisk(0, backup())).toBe('lose');
		expect(logoutRisk(0, backup({ exists: true }))).toBe('lose');
		expect(logoutRisk(0, { ...code, needsNewWay: true })).toBe('lose');
		expect(logoutRisk(0, { ...code, foreign: true })).toBe('lose');
	});

	it('is not known when a question got no answer', () => {
		expect(logoutRisk(null, backup())).toBe('unknown');
		expect(logoutRisk(0, null)).toBe('unknown');
		expect(logoutWords('unknown').body).toContain('does not know');
		expect(logoutWords('lose').title).toBe('You will lose your messages');
	});

	it('the settings only name other devices when there are some', () => {
		expect(noBackupText(1)).toContain('Your other devices are your backup.');
		expect(noBackupText(0)).toBe('No backup on the server. If you lose this device, you lose your messages.');
		expect(noBackupText(null)).toBe('No backup on the server.');
	});
});

describe('the words of the ways out', () => {
	it('leaving asks, and tells the owner why they cannot', () => {
		expect(leaveWords('Books', false)).toEqual({
			title: 'Leave Books?',
			body: 'You will need a new invite to join again.',
			button: 'Leave community'
		});
		const owner = leaveWords('Books', true);
		expect(owner.button).toBeNull();
		expect(owner.body).toContain('Hand it over to someone else or delete it first.');
	});

	it('blocking says what it does', () => {
		const w = blockWords('Oskar');
		expect(w.title).toBe('Block Oskar?');
		expect(w.body).toContain('still arrive');
	});

	it('only a kick and a ban are told', () => {
		expect(removedText('kicked', 'Books')).toBe('You were removed from Books');
		expect(removedText('banned', 'Books')).toBe('You were banned from Books');
		expect(removedText('left', 'Books')).toBeNull();
		expect(removedText('deleted', 'Books')).toBeNull();
	});
});
