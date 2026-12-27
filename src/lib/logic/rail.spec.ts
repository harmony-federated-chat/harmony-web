// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `rail.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import type { RailItem } from '../backend/types';
import { FOLDER_COLORS, MAX_FOLDERS, Rail, newFolderId, type Place, type Target } from './rail.svelte';

const rail = (ids: string[]): Rail => {
	const r = new Rail();
	r.setLayout([], ids);
	return r;
};
/** The rail as text: `a [b c] d`. */
const show = (r: Rail): string => r.entries.map((e) => ('folder' in e ? '[' + e.folder.communities.join(' ') + ']' : e.community)).join(' ');
const c = (id: string) => ({ community: id });
const f = (id: string) => ({ folder: id });

const drop = (r: Rail, dragged: RailItem, target: Target): boolean => r.dropTo(dragged, r.place(dragged, target));
/** The middle of an icon. */
const on = (item: RailItem): Target => ({ item, at: 0.5 });
/** The upper part of an icon. */
const above = (item: RailItem): Target => ({ item, at: 0.1 });
const end: Target = { end: true };
/** An item in a case: `a` is a community, `F` the folder. */
const named = (s: string): RailItem => (s === 'F' ? { folder: 'F' } : { community: s });

function told(p: Place): string {
	if ('nothing' in p) return 'nothing';
	if ('group' in p) return `folder with ${p.group}`;
	if ('into' in p) return `into ${p.into}`;
	const at = p.before ? `before ${'community' in p.before ? p.before.community : p.before.folder}` : 'last';
	return p.folder === null ? at : `in ${p.folder} ${at}`;
}

describe('the rail', () => {
	// The desktop has the same table (`rail.rs`).
	it('places of a drop', () => {
		// The rail is `a b [c d] e`; the folder is F.
		const start = () => {
			const r = new Rail();
			r.setLayout([{ community: 'a' }, { community: 'b' }, { folder: { id: 'F', name: null, color: null, communities: ['c', 'd'] } }, { community: 'e' }], ['a', 'b', 'c', 'd', 'e']);
			return r;
		};
		const item = (s: string, at: number): Target => ({ item: named(s), at });
		const top: Target = { top: true };
		const folderTop: Target = { folderTop: 'F' };
		const folderEnd: Target = { folderEnd: 'F' };
		const cases: [string, Target, string, string][] = [
			['e', top, 'before a', 'e a b [c d]'],
			['a', top, 'nothing', ''],
			['a', end, 'last', 'b [c d] e a'],
			['e', end, 'nothing', ''],
			['e', item('a', 0.1), 'before a', 'e a b [c d]'],
			['e', item('a', -0.05), 'before a', 'e a b [c d]'],
			['e', item('a', 0.9), 'before b', 'a e b [c d]'],
			['a', item('b', 0.9), 'before F', 'b a [c d] e'],
			['a', item('b', 0.1), 'nothing', ''],
			['b', item('a', 0.9), 'nothing', ''],
			['e', item('a', 0.25), 'folder with a', '[a e] b [c d]'],
			['e', item('a', 0.75), 'folder with a', '[a e] b [c d]'],
			['a', item('a', 0.5), 'nothing', ''],
			['c', item('a', 0.5), 'folder with a', '[a c] b [d] e'],
			['a', item('F', 0.5), 'into F', 'b [c d a] e'],
			['c', item('F', 0.5), 'nothing', ''],
			['a', item('F', 0.1), 'before F', 'b a [c d] e'],
			['a', item('F', 0.9), 'before e', 'b [c d] a e'],
			['c', item('F', 0.1), 'before F', 'a b c [d] e'],
			['c', item('a', 0.1), 'before a', 'c a b [d] e'],
			['d', top, 'before a', 'd a b [c] e'],
			['c', item('d', 0.9), 'in F last', 'a b [d c] e'],
			['d', item('c', 0.1), 'in F before c', 'a b [d c] e'],
			['c', item('d', 0.1), 'nothing', ''],
			['a', item('d', 0.3), 'in F before d', 'b [c a d] e'],
			['a', folderTop, 'in F before c', 'b [a c d] e'],
			['a', folderEnd, 'in F last', 'b [c d a] e'],
			['d', folderEnd, 'nothing', ''],
			['F', top, 'before a', '[c d] a b e'],
			['F', end, 'last', 'a b e [c d]'],
			['F', item('b', 0.4), 'before b', 'a [c d] b e'],
			['F', item('b', 0.6), 'nothing', ''],
			['F', item('e', 0.6), 'last', 'a b e [c d]'],
			['F', item('c', 0.5), 'nothing', ''],
			['F', folderEnd, 'nothing', ''],
		];
		for (const [dragged, target, place, after] of cases) {
			const r = start();
			const answer = r.place(named(dragged), target);
			const label = `${dragged} on ${JSON.stringify(target)}`;
			expect(told(answer), label).toBe(place);
			const changed = r.dropTo(named(dragged), answer);
			expect(changed, label).toBe(place !== 'nothing');
			expect(show(r), label).toBe(changed ? after : 'a b [c d] e');
		}
	});

	it('an emptied folder goes and the place stays', () => {
		const r = rail(['a', 'b', 'c']);
		r.toggleOpen(r.newFolder('a')!);
		expect(drop(r, named('a'), { item: named('b'), at: 0.9 })).toBe(true);
		expect(show(r)).toBe('b a c');
		expect(r.openFolder()).toBeUndefined();
	});

	// What a drag watches: it ends when the held item leaves where it was (another device).
	it('the list an item is in', () => {
		const r = rail(['a', 'b', 'c']);
		expect(r.listOf(named('a'))).toBeNull();
		expect(r.listOf(named('gone'))).toBeUndefined();
		const folder = r.newFolder('a')!;
		expect(r.listOf(named('a'))).toBe(folder);
		expect(r.listOf({ folder })).toBeNull();
	});

	it('move to top', () => {
		const r = rail(['a', 'b', 'c', 'd']);
		r.group('c', 'd');
		expect(r.moveToTop(named('d'))).toBe(true);
		expect(show(r)).toBe('a b [d c]');
		expect(r.moveToTop(named('a'))).toBe(false);
		expect(r.moveToTop({ folder: r.folderOf('c')!.id })).toBe(true);
		expect(show(r)).toBe('[d c] a b');
	});

	it('folder ids are ULIDs', () => {
		const id = newFolderId();
		expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
		expect(newFolderId()).not.toBe(id);
	});

	it('communities without a layout stay in order', () => {
		expect(show(rail(['a', 'b', 'c']))).toBe('a b c');
	});

	it('a layout is fitted to the communities', () => {
		const r = rail([]);
		r.setLayout(
			[
				{ community: 'a' },
				{ folder: { id: 'f', name: null, color: null, communities: ['b', 'gone'] } },
				{ folder: { id: 'empty', name: null, color: null, communities: ['gone'] } }
			],
			['a', 'b', 'new']
		);
		expect(show(r)).toBe('a [b] new');
	});

	it('dragging a community onto another makes a folder', () => {
		const r = rail(['a', 'b', 'c']);
		expect(drop(r, c('c'), on(c('a')))).toBe(true);
		expect(show(r)).toBe('[a c] b');
		expect(r.folderOf('c')).toBeDefined();
	});

	it('grouping keeps the place of the target', () => {
		const r = rail(['a', 'b', 'c', 'd']);
		expect(drop(r, c('a'), on(c('c')))).toBe(true);
		expect(show(r)).toBe('b [c a] d');
	});

	it('dropping on a folder or a member adds to it', () => {
		let r = rail(['a', 'b', 'c', 'd']);
		const id = r.group('a', 'b')!;
		expect(drop(r, c('c'), on(f(id)))).toBe(true);
		expect(show(r)).toBe('[a b c] d');
		expect(drop(r, c('d'), on(c('b')))).toBe(true);
		expect(show(r)).toBe('[a d b c]');
		// The last community leaving a folder removes it (a member dropped on the rail leaves).
		r = rail(['a', 'b', 'c']);
		const one = r.newFolder('a')!;
		expect(show(r)).toBe('[a] b c');
		expect(drop(r, c('a'), above(c('c')))).toBe(true);
		expect(show(r)).toBe('b a c');
		expect(r.folder(one)).toBeUndefined();
	});

	it('moving in and out of folders', () => {
		let r = rail(['a', 'b', 'c']);
		const id = r.group('a', 'b')!;
		expect(r.removeFromFolder('a')).toBe(true);
		expect(show(r)).toBe('[b] a c');
		expect(r.addToFolder('c', id, null)).toBe(true);
		expect(show(r)).toBe('[b c] a');
		expect(r.removeFromFolder('a')).toBe(false);
		// Taking the only member out leaves it where the folder was.
		r = rail(['a', 'b']);
		r.newFolder('b');
		expect(r.removeFromFolder('b')).toBe(true);
		expect(show(r)).toBe('a b');
	});

	it('dissolving puts the communities back in place', () => {
		const r = rail(['a', 'b', 'c', 'd']);
		const id = r.group('b', 'c')!;
		r.toggleOpen(id);
		expect(r.dissolve(id)).toBe(true);
		expect(show(r)).toBe('a b c d');
		expect(r.openFolder()).toBeUndefined();
		expect(r.dissolve(id)).toBe(false);
	});

	it('open and close', () => {
		const r = rail(['a', 'b']);
		const id = r.group('a', 'b')!;
		expect(r.openFolder()).toBeUndefined();
		r.toggleOpen(id);
		expect(r.openFolder()?.communities.length).toBe(2);
		r.toggleOpen(id);
		expect(r.openFolder()).toBeUndefined();
		r.toggleOpen(id);
		expect(r.close()).toBe(true);
		expect(r.close()).toBe(false);
		r.toggleOpen(id);
		r.sync(['a']);
		expect(show(r)).toBe('[a]');
		r.sync([]);
		expect(r.openFolder()).toBeUndefined();
	});

	it('rename and recolor', () => {
		const r = rail(['a']);
		const id = r.newFolder('a')!;
		expect(r.rename(id, '  Games  ')).toBe(true);
		expect(r.folder(id)?.name).toBe('Games');
		expect(r.rename(id, 'Games')).toBe(false);
		expect(r.rename(id, '   ')).toBe(true);
		expect(r.folder(id)?.name).toBeNull();
		expect(r.rename(id, 'x'.repeat(40))).toBe(true);
		expect(r.folder(id)?.name?.length).toBe(32);
		expect(r.recolor(id, FOLDER_COLORS[0])).toBe(true);
		expect(r.recolor(id, FOLDER_COLORS[0])).toBe(false);
	});

	it('move up and down', () => {
		const r = rail(['a', 'b', 'c']);
		expect(r.moveItem(c('a'), 1)).toBe(true);
		expect(show(r)).toBe('b a c');
		expect(r.moveItem(c('c'), 1)).toBe(false);
		expect(r.moveItem(c('b'), -1)).toBe(false);
		const id = r.group('a', 'c')!;
		expect(show(r)).toBe('b [a c]');
		// Inside a folder the community moves among its neighbours.
		expect(r.moveItem(c('c'), -1)).toBe(true);
		expect(show(r)).toBe('b [c a]');
		expect(r.moveItem(f(id), -1)).toBe(true);
		expect(show(r)).toBe('[c a] b');
	});

	it('dragging a folder reorders the rail', () => {
		const r = rail(['a', 'b', 'c', 'd']);
		const id = r.group('a', 'b')!;
		expect(show(r)).toBe('[a b] c d');
		expect(drop(r, f(id), on(c('d')))).toBe(true);
		expect(show(r)).toBe('c [a b] d');
		// A member of a folder is not a place in the rail.
		r.group('c', 'd');
		expect(show(r)).toBe('[c d] [a b]');
		expect(drop(r, f(id), on(c('d')))).toBe(false);
	});

	it('dragging a member onto the rail takes it out before the target', () => {
		let r = rail(['a', 'b', 'c', 'd']);
		r.group('b', 'c');
		expect(show(r)).toBe('a [b c] d');
		expect(drop(r, c('c'), above(c('a')))).toBe(true);
		expect(show(r)).toBe('c a [b] d');
		expect(drop(r, c('b'), above(c('d')))).toBe(true);
		expect(show(r)).toBe('c a b d');
		// Dropped on a folder in the rail: it moves into that folder.
		r = rail(['a', 'b', 'c', 'd']);
		const id = r.group('c', 'd')!;
		r.group('a', 'b');
		expect(show(r)).toBe('[a b] [c d]');
		expect(drop(r, c('b'), on(f(id)))).toBe(true);
		expect(show(r)).toBe('[a] [c d b]');
	});

	it('dragging a member to empty rail space puts it last', () => {
		const r = rail(['a', 'b', 'c']);
		r.group('a', 'b');
		expect(drop(r, c('a'), end)).toBe(true);
		expect(show(r)).toBe('[b] c a');
		expect(drop(r, c('b'), end)).toBe(true);
		expect(show(r)).toBe('c a b');
		expect(drop(r, c('b'), end)).toBe(false);
		expect(drop(r, c('nope'), end)).toBe(false);
	});

	it('dragging a member between folders', () => {
		const r = rail(['a', 'b', 'c', 'd']);
		const f1 = r.group('a', 'b')!;
		const f2 = r.group('c', 'd')!;
		expect(show(r)).toBe('[a b] [c d]');
		expect(drop(r, c('a'), on(f(f2)))).toBe(true);
		expect(show(r)).toBe('[b] [c d a]');
		expect(drop(r, c('d'), on(c('b')))).toBe(true);
		expect(show(r)).toBe('[d b] [c a]');
		expect(r.folder(f1)).toBeDefined();
	});

	it('dropping a member on its own folder or place changes nothing', () => {
		const r = rail(['a', 'b', 'c']);
		const id = r.group('a', 'b')!;
		expect(drop(r, c('b'), on(f(id)))).toBe(false);
		expect(drop(r, c('b'), on(c('b')))).toBe(false);
		expect(show(r)).toBe('[a b] c');
	});

	it('at most fifty folders', () => {
		const ids = Array.from({ length: 120 }, (_, i) => 'c' + i);
		const r = rail(ids);
		for (let i = 0; i < MAX_FOLDERS; i++) expect(r.newFolder('c' + i)).not.toBeNull();
		expect(r.newFolder('c60')).toBeNull();
		expect(r.group('c60', 'c61')).toBeNull();
	});

	// The desktop's `folder_title`: an unnamed folder is told from the others by its number.
	it('a folder without a name is numbered among the folders', () => {
		const r = rail(['a', 'b', 'c']);
		const first = r.newFolder('a')!;
		const second = r.newFolder('c')!;
		expect([r.title(first), r.title(second)]).toEqual(['Folder 1', 'Folder 2']);
		r.rename(second, 'Games');
		expect(r.title(second)).toBe('Games');
	});
});
