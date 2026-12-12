// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `roles.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import type { RoleInfo, RoleSet } from '../backend/types';
import {
	MAX_NAME,
	MemberRoles,
	RoleDraft,
	RolesTab,
	canAssign,
	canEdit,
	canGrant,
	canMove,
	hexOf,
	isEveryone,
	moved,
	parseColor,
	rolesToSave,
	type RolesApi
} from './roles.svelte';

const ADMINISTRATOR = 1n << 31n;
const MANAGE_ROLES = 1n << 9n;
const SEND = 1n << 1n;
const BAN = 1n << 13n;

const role = (id: string, name: string, position: number, permissions: bigint): RoleInfo => ({
	id,
	name,
	color: [1, 2, 3],
	position,
	permissions,
	hoist: false,
	mentionable: false
});

/** Admin (3), Mods (2), Fans (1) and `@everyone`; the user is a Mods member who holds
 * `MANAGE_ROLES` and `SEND_MESSAGES`. */
const set = (): RoleSet => ({
	community: 'g',
	roles: [role('admin', 'Admin', 3, ADMINISTRATOR), role('mods', 'Mods', 2, MANAGE_ROLES | SEND), role('fans', 'Fans', 1, SEND), role('g', '@everyone', 0, SEND)],
	owner: false,
	position: 2,
	permissions: MANAGE_ROLES | SEND
});
const get = (s: RoleSet, id: string) => s.roles.find((r) => r.id === id)!;

describe('roles logic', () => {
	it('types colours as hex', () => {
		expect(parseColor('')).toBeNull();
		expect(parseColor('  ')).toBeNull();
		expect(parseColor('#ff8000')).toEqual([255, 128, 0]);
		expect(parseColor('FF8000')).toEqual([255, 128, 0]);
		expect(parseColor('#f80')).toEqual([255, 136, 0]);
		expect(() => parseColor('#ff80')).toThrow();
		expect(() => parseColor('#gg0000')).toThrow();
		expect(hexOf([255, 128, 0])).toBe('#ff8000');
		expect(hexOf(null)).toBe('');
	});

	it('lets the hierarchy decide what can be touched', () => {
		const s = set();
		expect(canEdit(s, get(s, 'admin'))).toBe(false);
		expect(canEdit(s, get(s, 'mods'))).toBe(false);
		expect(canEdit(s, get(s, 'fans'))).toBe(true);
		expect(canEdit(s, get(s, 'g'))).toBe(true);
		expect(canMove(s, get(s, 'g'))).toBe(false);
		expect(canAssign(s, get(s, 'g'))).toBe(false);
		const owner = { ...set(), owner: true, position: 2147483647, permissions: 0xffffffffffffffffn };
		expect(canEdit(owner, get(owner, 'admin'))).toBe(true);
		expect(canMove(owner, get(owner, 'admin'))).toBe(true);
		expect(isEveryone(s, get(s, 'g'))).toBe(true);
	});

	it('grants only permissions the user holds', () => {
		const s = set();
		expect(canGrant(s, SEND)).toBe(true);
		expect(canGrant(s, BAN)).toBe(false);
		expect(canGrant({ ...set(), permissions: ADMINISTRATOR }, BAN)).toBe(true);
	});

	it('trades places with the neighbour', () => {
		const s = set();
		s.roles.splice(3, 0, role('new', 'New', 0, 0n));
		s.roles[3].position = 1;
		s.roles[2].position = 2;
		s.roles[1].position = 3;
		s.roles[0].position = 4;
		s.position = 3;
		// Admin 4, Mods 3, Fans 2, New 1, @everyone 0: the user is Mods.
		expect(moved(s, 'fans', false)).toEqual([['fans', 1], ['new', 2]]);
		expect(moved(s, 'new', false)).toBeNull();
		expect(moved(s, 'new', true)).toEqual([['new', 2], ['fans', 1]]);
		expect(moved(s, 'fans', true)).toBeNull();
		expect(moved(s, 'admin', false)).toBeNull();
		expect(moved(s, 'g', true)).toBeNull();
		expect(moved(s, 'missing', true)).toBeNull();
	});

	it('checks a draft before it is saved', () => {
		const r = role('fans', 'Fans', 1, SEND);
		let d = RoleDraft.of(r);
		expect(d.differs(r)).toBe(false);
		d.name = '  Friends ';
		expect(d.differs(r)).toBe(true);
		expect(d.patch()).toMatchObject({ name: 'Friends' });
		d.name = '   ';
		expect('error' in d.patch()).toBe(true);
		d.name = 'x'.repeat(MAX_NAME + 1);
		expect('error' in d.patch()).toBe(true);
		d = RoleDraft.of(r);
		d.color = 'nope';
		expect('error' in d.patch()).toBe(true);
		expect(d.differs(r)).toBe(true);
		d.color = '#010203';
		expect(d.differs(r)).toBe(false);
		d.permissions |= BAN;
		const patch = d.patch();
		expect(patch).toMatchObject({ permissions: SEND | BAN, color: [1, 2, 3] });
	});

	it("keeps the roles the user may not touch when saving a member's roles", () => {
		const s = set();
		expect(rolesToSave(s, ['admin', 'fans'], new Set())).toEqual(['admin']);
		expect(rolesToSave(s, ['admin'], new Set(['fans']))).toEqual(['admin', 'fans']);
		expect(rolesToSave(s, [], new Set(['mods', 'g']))).toEqual([]);
	});
});

function api(over: Partial<RolesApi> = {}): RolesApi & { calls: string[] } {
	const calls: string[] = [];
	return {
		calls,
		saveRole: async (id) => void calls.push(`save ${id}`),
		createRole: async (name) => (calls.push(`create ${name}`), 'helpers'),
		moveRoles: async () => void calls.push('move'),
		deleteRole: async (id) => void calls.push(`delete ${id}`),
		changed: async () => void calls.push('changed'),
		...over
	};
}
const tabOf = (a: RolesApi = api()) => new RolesTab(set(), a);
const never = () => new Promise<never>(() => {});

describe('the Roles tab', () => {
	it('selects the first role the user may edit', () => {
		expect(tabOf().selected).toBe('fans');
	});

	it('keeps edits as a draft until saved and can discard them', () => {
		const t = tabOf();
		t.setName('Friends');
		t.setPerm(SEND, false);
		t.setHoist(true);
		t.setPalette([9, 9, 9]);
		const fans = get(t.set, 'fans');
		expect(fans.name).toBe('Fans');
		const d = t.draftOf(fans);
		expect(d.name).toBe('Friends');
		expect(d.permissions & SEND).toBe(0n);
		expect(d.hoist).toBe(true);
		expect(d.color).toBe('#090909');
		expect(t.dirty(fans)).toBe(true);
		t.discard();
		expect(t.dirty(get(t.set, 'fans'))).toBe(false);
		expect(Object.keys(t.drafts)).toEqual([]);
	});

	it('cannot switch on a permission the user lacks', () => {
		const t = tabOf();
		t.setPerm(BAN, true);
		expect(t.draftOf(t.selectedRole()!).permissions & BAN).toBe(0n);
		t.setPerm(SEND, false);
		expect(t.draftOf(t.selectedRole()!).permissions & SEND).toBe(0n);
	});

	it('makes roles above the user and the name of everyone read-only', () => {
		const t = tabOf();
		t.select('admin');
		t.setName('Boss');
		expect(Object.keys(t.drafts)).toEqual([]);
		t.select('g');
		t.setName('Everybody');
		t.setPerm(SEND, false);
		const d = t.draftOf(t.selectedRole()!);
		expect(d.name).toBe('@everyone');
		expect(d.permissions & SEND).toBe(0n);
	});

	it('is busy until the answer and keeps the draft on failure', async () => {
		let fail = true;
		const t = tabOf(
			api({
				saveRole: async () => {
					if (fail) throw new Error('Not allowed.');
				}
			})
		);
		t.setName('Friends');
		const p = t.save();
		expect(t.busy).toBe(true);
		await p;
		expect(t.busy).toBe(false);
		expect(t.notice).toBe('Not allowed.');
		expect(t.drafts['fans']).toBeDefined();
		fail = false;
		await t.save();
		expect(t.busy).toBe(false);
		expect(Object.keys(t.drafts)).toEqual([]);
		expect(t.notice).toBe('Saved.');
	});

	it('does not send a bad draft', async () => {
		const a = api();
		const t = tabOf(a);
		t.setColor('zzz');
		await t.save();
		expect(t.busy).toBe(false);
		expect(t.notice).not.toBeNull();
		expect(a.calls).toEqual([]);
	});

	it('keeps the drafts on a reload', () => {
		const t = tabOf();
		t.setName('Friends');
		const s = structuredClone(t.set);
		s.roles[2].name = 'Fans!';
		t.loaded(s);
		expect(get(t.set, 'fans').name).toBe('Fans!');
		expect(t.draftOf(t.selectedRole()!).name).toBe('Friends');
		// A draft of a role that is gone is dropped.
		const gone = structuredClone(t.set);
		gone.roles = gone.roles.filter((r) => r.id !== 'fans');
		t.loaded(gone);
		expect(Object.keys(t.drafts)).toEqual([]);
		expect(t.selected).not.toBe('fans');
	});

	it('needs a name for a new role and selects it once made', async () => {
		const a = api();
		const t = tabOf(a);
		await t.create();
		expect(a.calls).toEqual([]);
		expect(t.notice).toBe('Give the new role a name.');
		t.newName = '  Helpers ';
		const p = t.create();
		expect(t.busy).toBe(true);
		await p;
		expect(t.busy).toBe(false);
		expect(a.calls).toContain('create Helpers');
		expect(t.newName).toBe('');
		expect(t.selected).toBe('helpers');
		expect(t.notice).toBe('Role made. Choose what it allows, then save.');
	});

	it('moves only where allowed', async () => {
		const a = api();
		const t = tabOf(a);
		await t.move('admin', false);
		await t.move('fans', true);
		await t.move('fans', false);
		expect(a.calls).toEqual([]);
		expect(t.busy).toBe(false);
	});

	it('asks first and never deletes everyone', async () => {
		const a = api();
		const t = tabOf(a);
		await t.delete();
		expect(a.calls).toEqual([]);
		t.askDelete();
		expect(t.confirmDelete).toBe('fans');
		t.cancelDelete();
		expect(t.confirmDelete).toBeNull();
		t.askDelete();
		const p = t.delete();
		expect(t.busy).toBe(true);
		await p;
		expect(t.busy).toBe(false);
		expect(t.confirmDelete).toBeNull();
		expect(a.calls).toContain('delete fans');
		expect(t.notice).toBe('Role deleted.');
		t.select('g');
		t.askDelete();
		expect(t.confirmDelete).toBeNull();
	});

	it('takes no edits while busy', () => {
		const t = tabOf(api({ saveRole: never }));
		t.setName('Friends');
		void t.save();
		t.setName('Other');
		expect(t.draftOf(t.selectedRole()!).name).toBe('Friends');
	});
});

describe('the role checklist on a profile', () => {
	const open = (current: string[], rank: number, a = api()) => {
		const m = new MemberRoles(current, rank, async (roles) => void a.calls.push(`set ${roles.join()}`));
		return { m, a };
	};

	it('offers the roles the user may give', async () => {
		const { m, a } = open(['fans'], 1);
		expect(m.set).toBeNull();
		m.loaded(set());
		expect(m.current).toEqual(['fans']);
		expect(m.chosen.has('fans')).toBe(true);
		m.toggle('fans', false);
		m.toggle('admin', true);
		expect(m.chosen.size).toBe(0);
		const p = m.save();
		expect(m.busy).toBe(true);
		await p;
		expect(m.busy).toBe(false);
		expect(m.done).toBe(true);
		expect(a.calls).toEqual(['set ']);
	});

	it('keeps the checklist open with the error on failure', async () => {
		const m = new MemberRoles(['fans'], 1, async () => {
			throw new Error('Nope.');
		});
		m.loaded(set());
		await m.save();
		expect(m.busy).toBe(false);
		expect(m.note).toBe('Nope.');
		expect(m.done).toBe(false);
	});

	it('cannot change a member above the user', async () => {
		const { m, a } = open(['admin'], 3);
		m.loaded(set());
		expect(m.locked && m.note !== null).toBe(true);
		await m.save();
		expect(m.busy).toBe(false);
		expect(a.calls).toEqual([]);
	});
});
