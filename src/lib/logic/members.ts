// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Member, Role, User } from '../backend/types';

export interface MemberGroup {
	key: string;
	title: string;
	color?: string;
	users: User[];
}

/** Discord-style roster: hoisted roles (online only), then Online, then Offline. */
export function groupMembers(
	roles: Role[],
	members: Member[],
	users: Record<Id, User>,
	/** The name shown for a person where they are listed. */
	name: (id: Id) => string = (id) => users[id].displayName
): MemberGroup[] {
	const byName = (a: User, b: User) => name(a.id).localeCompare(name(b.id));
	const sorted = [...roles].sort((a, b) => a.position - b.position);
	const hoisted = sorted.filter((r) => r.hoist);
	const taken = new Set<Id>();
	const groups: MemberGroup[] = [];

	const present = members
		.map((m) => ({ m, user: users[m.userId] }))
		.filter((x): x is { m: Member; user: User } => !!x.user);

	for (const role of hoisted) {
		const list = present
			.filter(
				({ m, user }) =>
					!taken.has(user.id) && user.presence !== 'offline' && m.roleIds.includes(role.id)
			)
			.map((x) => x.user)
			.sort(byName);
		list.forEach((x) => taken.add(x.id));
		if (list.length) groups.push({ key: role.id, title: role.name, color: role.color, users: list });
	}
	const rest = present.filter((x) => !taken.has(x.user.id)).map((x) => x.user);
	const online = rest.filter((x) => x.presence !== 'offline').sort(byName);
	const offline = rest.filter((x) => x.presence === 'offline').sort(byName);
	if (online.length) groups.push({ key: 'online', title: 'Online', users: online });
	if (offline.length) groups.push({ key: 'offline', title: 'Offline', users: offline });
	return groups;
}

/** A member's name colour in a community: that of their highest role with a colour (desktop `role_color`). */
export function nameColor(roles: Role[], members: Member[], userId: Id): string | undefined {
	const has = members.find((m) => m.userId === userId)?.roleIds ?? [];
	let top: Role | undefined;
	for (const r of roles) if (r.color && has.includes(r.id) && (!top || r.position < top.position)) top = r;
	return top?.color;
}

export function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return '?';
	return parts
		.slice(0, 2)
		.map((p) => p[0].toUpperCase())
		.join('');
}

/** Picks a stable hue for an id, for avatar colours. */
export function hueFor(id: string): number {
	let h = 0;
	for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
	return h % 360;
}
