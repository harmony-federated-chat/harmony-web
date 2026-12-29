// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The menu on a user, with the mod actions (desktop `usermenu.rs`). */

import type { Id, Member, ModPerms, Role } from '../backend/types';

export const TIMEOUTS: [number, string][] = [
	[600, '10 min'],
	[3_600, '1 hour'],
	[86_400, '1 day'],
	[604_800, '1 week']
];

export type Item = { kind: 'profile' | 'message' | 'mention' | 'block' | 'unblock' | 'reportServer' | 'roles' | 'kick' | 'ban' } | { kind: 'timeout'; seconds: number };

/** Who the menu is about, and what the user may do to them. */
export interface Subject {
	isMe: boolean;
	inCommunity: boolean;
	perms: ModPerms;
	myRank: number;
	theirRank: number;
	theirOwner: boolean;
	/** The user blocked them. */
	blocked?: boolean;
	/** They are of another server, which can be reported. */
	foreign?: boolean;
}

/** Whether the user may moderate this one (not themselves, not the owner, only below their rank). */
export const mayAct = (s: Subject) => s.inCommunity && !s.isMe && !s.theirOwner && (s.perms.owner || s.myRank > s.theirRank);

/** The lines of the menu, by permission. */
export function items(s: Subject): Item[] {
	const out: Item[] = [{ kind: 'profile' }];
	if (!s.isMe) out.push({ kind: 'message' }, { kind: 'mention' }, { kind: s.blocked ? 'unblock' : 'block' });
	if (!s.isMe && s.foreign) out.push({ kind: 'reportServer' });
	if (mayAct(s)) {
		if (s.perms.manageRoles) out.push({ kind: 'roles' });
		if (s.perms.kick) {
			for (const [seconds] of TIMEOUTS) out.push({ kind: 'timeout', seconds });
			out.push({ kind: 'kick' });
		}
		if (s.perms.ban) out.push({ kind: 'ban' });
	}
	return out;
}

/** Reads the subject from a community's roster; `community` absent (a DM) leaves no mod actions. */
export function subjectOf(c: { me: Id; user: Id; owner?: Id; roles: Role[]; members: Member[]; perms: ModPerms; inCommunity?: boolean; blocked?: boolean; foreign?: boolean }): Subject {
	const rank = (u: Id) => {
		const m = c.members.find((m) => m.userId === u);
		return Math.max(0, ...c.roles.filter((r) => m?.roleIds.includes(r.id)).map((r) => r.position));
	};
	return {
		isMe: c.user === c.me,
		inCommunity: c.inCommunity ?? true,
		perms: c.perms,
		myRank: rank(c.me),
		theirRank: rank(c.user),
		theirOwner: c.owner === c.user,
		blocked: c.blocked,
		foreign: c.foreign
	};
}

export const timeoutLabel = (seconds: number) => TIMEOUTS.find(([s]) => s === seconds)?.[1] ?? 'a while';

export const itemLabel = (i: Item): string => {
	switch (i.kind) {
		case 'profile':
			return 'Profile';
		case 'message':
			return 'Message';
		case 'mention':
			return 'Mention';
		case 'block':
			return 'Block';
		case 'unblock':
			return 'Unblock';
		case 'reportServer':
			return 'Report this server';
		case 'roles':
			return 'Roles...';
		case 'timeout':
			return `Time out ${timeoutLabel(i.seconds)}`;
		case 'kick':
			return 'Kick';
		case 'ban':
			return 'Ban';
	}
};

export type ModTarget = { kind: 'kick' | 'ban'; name: string } | { kind: 'timeout'; name: string; seconds: number };

/** The words of the confirmation of a mod action. */
export function confirmWords(t: ModTarget): {
	title: string;
	button: string;
	body: string;
} {
	switch (t.kind) {
		case 'kick':
			return {
				title: `Kick ${t.name}?`,
				button: 'Kick',
				body: 'They leave the community and can join again with an invite.'
			};
		case 'ban':
			return {
				title: `Ban ${t.name}?`,
				button: 'Ban',
				body: "They leave the community and can't join again until you lift the ban."
			};
		case 'timeout':
			return {
				title: `Time ${t.name} out for ${timeoutLabel(t.seconds)}?`,
				button: 'Time out',
				body: 'They can read but not write, react or join voice until it ends.'
			};
	}
}

/** What was done, for the note after it. */
export function doneText(t: ModTarget): string {
	switch (t.kind) {
		case 'kick':
			return `${t.name} was kicked.`;
		case 'ban':
			return `${t.name} was banned.`;
		case 'timeout':
			return `${t.name} is timed out for ${timeoutLabel(t.seconds)}.`;
	}
}
