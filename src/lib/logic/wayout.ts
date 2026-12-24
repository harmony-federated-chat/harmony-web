// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The ways out: logging out, leaving, blocking and being removed. The words are the desktop's. */

import type { BackupStatus } from '../backend/types';

export type LogoutRisk = 'none' | 'lose' | 'unknown';

/** `others`: other approved devices; `backup`: the key backup. `null`: not known. */
export function logoutRisk(others: number | null, backup: BackupStatus | null): LogoutRisk {
	const usable = !!backup?.exists && (backup.hasPasskey || backup.hasRecoveryCode) && !backup.needsNewWay && !backup.foreign;
	if (usable || (others ?? 0) > 0) return 'none';
	return others === null || backup === null ? 'unknown' : 'lose';
}

export const logoutWords = (risk: Exclude<LogoutRisk, 'none'>) =>
	risk === 'lose'
		? {
				title: 'You will lose your messages',
				body: 'This is your only device and you have no key backup. If you log out, you cannot read your messages again.'
			}
		: {
				title: 'Log out?',
				body: 'Harmony does not know whether you have another device or a key backup. Without either, you lose your messages when you log out.'
			};

export function noBackupText(others: number | null): string {
	if (others === null) return 'No backup on the server.';
	return others > 0
		? 'No backup on the server. Your other devices are your backup.'
		: 'No backup on the server. If you lose this device, you lose your messages.';
}

/** The question before leaving; `button` is `null` for the owner, who cannot. */
export const leaveWords = (name: string, owner: boolean): { title: string; body: string; button: string | null } =>
	owner
		? {
				title: `You cannot leave ${name}`,
				body: 'You own this community. Hand it over to someone else or delete it first.',
				button: null
			}
		: { title: `Leave ${name}?`, body: 'You will need a new invite to join again.', button: 'Leave community' };

export const blockWords = (name: string) => ({
	title: `Block ${name}?`,
	body: 'They can no longer send you a message request, start a new chat with you or use your invite link, and they are not told. Messages in chats you already share still arrive.',
	button: 'Block'
});

/** What to say when a community was taken away; nothing when the user left or it was deleted. */
export function removedText(reason: string, name: string): string | null {
	if (reason === 'kicked') return `You were removed from ${name}`;
	if (reason === 'banned') return `You were banned from ${name}`;
	return null;
}
