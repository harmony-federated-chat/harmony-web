// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The ways out: logging out, leaving, blocking and being removed. The words are the desktop's. */

import type { BackupStatus } from '../backend/types';

export type LogoutRisk = 'none' | 'lose' | 'unopened' | 'unsaved' | 'unknown';

/** `others`: other approved devices; `backup`: the key backup. `null`: not known. A backup only
 * counts when this device holds its key: without it nothing is added to it. */
export function logoutRisk(others: number | null, backup: BackupStatus | null): LogoutRisk {
	const openable = !!backup?.exists && (backup.hasPasskey || backup.hasRecoveryCode) && !backup.needsNewWay && !backup.foreign;
	if ((openable && backup.holdsKey) || (others ?? 0) > 0) return 'none';
	if (others === null || backup === null) return 'unknown';
	return openable ? 'unopened' : 'lose';
}

const LOOKUP_LIMIT = 5000;
const UPLOAD_LIMIT = 10_000;

export interface LogoutLookups {
	others: () => Promise<number>;
	backup: () => Promise<BackupStatus>;
	/** Adds what the backup lacks; resolves once the server has it. */
	upload: () => Promise<unknown>;
}

/** What logging out risks now. It always answers: a server that does not is not waited for. */
export async function askLogoutRisk({ others, backup, upload }: LogoutLookups): Promise<LogoutRisk> {
	const late = after(LOOKUP_LIMIT);
	const answer = <T>(lookup: () => Promise<T>) =>
		Promise.race([Promise.resolve().then(lookup).catch(() => null), late.done]);
	const [n, status] = await Promise.all([answer(others), answer(backup)]);
	late.cancel();
	const risk = logoutRisk(n, status);
	// With no other device to rely on, the backup has to have the newest keys too.
	if (risk !== 'none' || (n ?? 0) > 0) return risk;
	const slow = after(UPLOAD_LIMIT);
	const saved = await Promise.race([
		Promise.resolve()
			.then(upload)
			.then(
				() => true,
				() => false
			),
		slow.done
	]);
	slow.cancel();
	return saved ? 'none' : 'unsaved';
}

function after(ms: number) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const done = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ms)));
	return { done, cancel: () => clearTimeout(timer) };
}

const WORDS: Record<Exclude<LogoutRisk, 'none'>, { title: string; body: string }> = {
	lose: {
		title: 'You will lose your messages',
		body: 'This is your only device and you have no key backup. If you sign out, you cannot read your messages again.'
	},
	unopened: {
		title: 'This device is not using your key backup',
		body: 'This is your only device and it does not have the key of your backup. If you sign out, you may not be able to read your messages again.'
	},
	unsaved: {
		title: 'Your newest messages may not be in the backup yet',
		body: 'They could not be added to it just now. If you sign out, you may not be able to read them again.'
	},
	unknown: {
		title: 'Sign out?',
		body: 'Harmony does not know whether you have another device or a key backup. Without either, you lose your messages when you sign out.'
	}
};

export const logoutWords = (risk: Exclude<LogoutRisk, 'none'>) => WORDS[risk];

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
	body: 'They can no longer send you a message request, start a new chat with you or use your invite link, and they are not told.',
	button: 'Block'
});

/** What to say when a community was taken away; nothing when the user left or it was deleted. */
export function removedText(reason: string, name: string): string | null {
	if (reason === 'kicked') return `You were removed from ${name}`;
	if (reason === 'banned') return `You were banned from ${name}`;
	if (reason === 'moved') return 'Moved to your new account';
	if (reason === 'closed') return `${name} was closed by the server's administrator.`;
	return null;
}
