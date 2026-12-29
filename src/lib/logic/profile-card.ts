// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The rules of the profile card (desktop `view_profile.rs`): which actions stand where, what a
 * persona's card shows, and which roles can be taken away or given. */

import type { PersonaMark, ProfileView, Role, RoleSet } from '../backend/types';
import { canAssign } from './roles.svelte';

export type MainAction = 'edit' | 'message' | 'unblock';
export interface MenuAction {
	kind: 'status' | 'report-server' | 'block';
	label: string;
	danger?: boolean;
}

/** The one button under the card, and what is behind "…" (dangerous ones last). */
export function cardActions(c: { mine: boolean; blocked: boolean; hasStatus: boolean; foreign?: boolean }): { main: MainAction; menu: MenuAction[] } {
	if (c.mine) return { main: 'edit', menu: [{ kind: 'status', label: c.hasStatus ? 'Change status' : 'Set status' }] };
	const report: MenuAction[] = c.foreign ? [{ kind: 'report-server', label: 'Report this server' }] : [];
	if (c.blocked) return { main: 'unblock', menu: report };
	return { main: 'message', menu: [...report, { kind: 'block', label: 'Block', danger: true }] };
}

/** What the card shows of a profile. A persona's (`masked`) shows nothing that is the account's:
 * its own bio and banner, and neither the account's age nor its communities. The own profile
 * (`mine`) names no communities in common. */
export function cardFacts(view: ProfileView, masked: boolean, persona: Pick<PersonaMark, 'bio' | 'banner'> | undefined, mine = false) {
	return {
		bio: masked ? persona?.bio : view.bio,
		hasBanner: masked ? !!persona?.banner : view.hasBanner,
		joined: view.joined,
		created: masked ? undefined : view.created,
		mutual: masked || mine ? [] : view.mutual
	};
}

/** Role chips shown before the rest is folded away. */
export const ROLE_LIMIT = 8;

/** The chips: × on the roles the user may take away, and those they may give. `set` is `null`
 * for who may not manage roles (or before it is loaded). */
export function roleChips(held: Role[], set: RoleSet | null, locked: boolean) {
	const may = set && !locked ? new Set(set.roles.filter((r) => canAssign(set, r)).map((r) => r.id)) : new Set<string>();
	return {
		held: held.map((r) => ({ ...r, removable: may.has(r.id) })),
		addable: set && !locked ? set.roles.filter((r) => may.has(r.id) && !held.some((h) => h.id === r.id)) : []
	};
}
