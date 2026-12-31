// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BackupStatus } from '../backend/types';
import { askLogoutRisk, blockWords, leaveWords, logoutRisk, logoutWords, noBackupText, removedText } from './wayout';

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
const code = backup({ exists: true, hasRecoveryCode: true, holdsKey: true });

describe('what logging out risks', () => {
	it('nothing with another approved device or a usable backup', () => {
		expect(logoutRisk(1, backup())).toBe('none');
		expect(logoutRisk(0, code)).toBe('none');
		expect(logoutRisk(null, code)).toBe('none');
		expect(logoutRisk(2, null)).toBe('none');
		expect(logoutRisk(0, backup({ exists: true, hasPasskey: true, holdsKey: true }))).toBe('none');
	});

	it('the messages on the only device without a way into a backup', () => {
		expect(logoutRisk(0, backup())).toBe('lose');
		expect(logoutRisk(0, backup({ exists: true }))).toBe('lose');
		expect(logoutRisk(0, { ...code, needsNewWay: true })).toBe('lose');
		expect(logoutRisk(0, { ...code, foreign: true })).toBe('lose');
	});

	it('a backup whose key this device does not hold is not one', () => {
		expect(logoutRisk(0, { ...code, holdsKey: false })).toBe('unopened');
		expect(logoutRisk(null, { ...code, holdsKey: false })).toBe('unknown');
		expect(logoutRisk(1, { ...code, holdsKey: false })).toBe('none');
		expect(logoutWords('unopened').title).toBe('This device is not using your key backup');
		expect(logoutWords('unsaved').title).toBe('Your newest messages may not be in the backup yet');
	});

	it('is not known when a question got no answer', () => {
		expect(logoutRisk(null, backup())).toBe('unknown');
		expect(logoutRisk(0, null)).toBe('unknown');
		expect(logoutWords('unknown').body).toContain('does not know');
		// One word for leaving this device: "Sign out".
		for (const risk of ['lose', 'unopened', 'unsaved', 'unknown'] as const) {
			const words = logoutWords(risk);
			expect(`${words.title} ${words.body}`).not.toMatch(/log(ged|ging)? (out|in)/i);
		}
		expect(logoutWords('unknown').title).toBe('Sign out?');
		expect(logoutWords('lose').title).toBe('You will lose your messages');
	});

	it('the settings only name other devices when there are some', () => {
		expect(noBackupText(1)).toContain('Your other devices are your backup.');
		expect(noBackupText(0)).toBe('No backup on the server. If you lose this device, you lose your messages.');
		expect(noBackupText(null)).toBe('No backup on the server.');
	});
});

describe('asking before logging out', () => {
	afterEach(() => void vi.useRealTimers());
	const never = () => new Promise<never>(() => {});
	const ask = (over: Partial<Parameters<typeof askLogoutRisk>[0]> = {}) => {
		const lookups = { others: async () => 0, backup: async () => code, upload: vi.fn(async () => 1), ...over };
		return { lookups, risk: askLogoutRisk(lookups) };
	};

	it('uploads what is left first when the backup is what makes it safe', async () => {
		const a = ask();
		expect(await a.risk).toBe('none');
		expect(a.lookups.upload).toHaveBeenCalledOnce();
		const b = ask({ others: async () => 1 });
		expect(await b.risk).toBe('none');
		expect(b.lookups.upload).not.toHaveBeenCalled();
		expect(await ask({ others: never }).lookups.upload).not.toHaveBeenCalled();
	});

	it('says so when the upload fails or takes more than 10 s', async () => {
		expect(await ask({ upload: async () => Promise.reject(new Error('offline')) }).risk).toBe('unsaved');
		vi.useFakeTimers();
		const { risk } = ask({ upload: never });
		await vi.advanceTimersByTimeAsync(10_000);
		expect(await risk).toBe('unsaved');
	});

	it('waits at most 5 s for both lookups together', async () => {
		vi.useFakeTimers();
		let got: string | undefined;
		void ask({ others: never, backup: never }).risk.then((r) => (got = r));
		await vi.advanceTimersByTimeAsync(5000);
		expect(got).toBe('unknown');
	});

	it('takes a lookup that throws at once as unanswered', async () => {
		const gone = () => {
			throw new Error('Not signed in.');
		};
		expect(await ask({ others: gone, backup: async () => backup() }).risk).toBe('unknown');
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
		expect(w.body).not.toContain('arrive');
	});

	it('a membership that moved is not said as a removal', () => {
		expect(removedText('moved', 'Books')).toBe('Moved to your new account');
	});

	it('only a kick and a ban are told', () => {
		expect(removedText('kicked', 'Books')).toBe('You were removed from Books');
		expect(removedText('banned', 'Books')).toBe('You were banned from Books');
		expect(removedText('closed', 'Books')).toBe("Books was closed by the server's administrator.");
		expect(removedText('left', 'Books')).toBeNull();
		expect(removedText('deleted', 'Books')).toBeNull();
	});
});
