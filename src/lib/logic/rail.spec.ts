// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `rail.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import { FOLDER_COLORS, MAX_FOLDERS, Rail, newFolderId } from './rail.svelte';

const rail = (ids: string[]): Rail => {
	const r = new Rail();
	r.setLayout([], ids);
	return r;
};
/** The rail as text: `a [b c] d`. */
const show = (r: Rail): string => r.entries.map((e) => ('folder' in e ? '[' + e.folder.communities.join(' ') + ']' : e.community)).join(' ');
const c = (id: string) => ({ community: id });
const f = (id: string) => ({ folder: id });

describe('the rail', () => {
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
		expect(r.dropOn(c('c'), c('a'))).toBe(true);
		expect(show(r)).toBe('[a c] b');
		expect(r.folderOf('c')).toBeDefined();
	});

	it('grouping keeps the place of the target', () => {
		const r = rail(['a', 'b', 'c', 'd']);
		expect(r.dropOn(c('a'), c('c'))).toBe(true);
		expect(show(r)).toBe('b [c a] d');
	});

	it('dropping on a folder or a member adds to it', () => {
		let r = rail(['a', 'b', 'c', 'd']);
		const id = r.group('a', 'b')!;
		expect(r.dropOn(c('c'), f(id))).toBe(true);
		expect(show(r)).toBe('[a b c] d');
		expect(r.dropOn(c('d'), c('b'))).toBe(true);
		expect(show(r)).toBe('[a d b c]');
		// The last community leaving a folder removes it (a member dropped on the rail leaves).
		r = rail(['a', 'b', 'c']);
		const one = r.newFolder('a')!;
		expect(show(r)).toBe('[a] b c');
		expect(r.dropOn(c('a'), c('c'))).toBe(true);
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
		expect(r.dropOn(f(id), c('d'))).toBe(true);
		expect(show(r)).toBe('c [a b] d');
		// A member of a folder is not a place in the rail.
		r.group('c', 'd');
		expect(show(r)).toBe('[c d] [a b]');
		expect(r.dropOn(f(id), c('d'))).toBe(false);
	});

	it('dragging a member onto the rail takes it out before the target', () => {
		let r = rail(['a', 'b', 'c', 'd']);
		r.group('b', 'c');
		expect(show(r)).toBe('a [b c] d');
		expect(r.dropOn(c('c'), c('a'))).toBe(true);
		expect(show(r)).toBe('c a [b] d');
		expect(r.dropOn(c('b'), c('d'))).toBe(true);
		expect(show(r)).toBe('c a b d');
		// Dropped on a folder in the rail: it moves into that folder.
		r = rail(['a', 'b', 'c', 'd']);
		const id = r.group('c', 'd')!;
		r.group('a', 'b');
		expect(show(r)).toBe('[a b] [c d]');
		expect(r.dropOn(c('b'), f(id))).toBe(true);
		expect(show(r)).toBe('[a] [c d b]');
	});

	it('dragging a member to empty rail space puts it last', () => {
		const r = rail(['a', 'b', 'c']);
		r.group('a', 'b');
		expect(r.dropAtEnd(c('a'))).toBe(true);
		expect(show(r)).toBe('[b] c a');
		expect(r.dropAtEnd(c('b'))).toBe(true);
		expect(show(r)).toBe('c a b');
		expect(r.dropAtEnd(c('b'))).toBe(false);
		expect(r.dropAtEnd(c('nope'))).toBe(false);
	});

	it('dragging a member between folders', () => {
		const r = rail(['a', 'b', 'c', 'd']);
		const f1 = r.group('a', 'b')!;
		const f2 = r.group('c', 'd')!;
		expect(show(r)).toBe('[a b] [c d]');
		expect(r.dropOn(c('a'), f(f2))).toBe(true);
		expect(show(r)).toBe('[b] [c d a]');
		expect(r.dropOn(c('d'), c('b'))).toBe(true);
		expect(show(r)).toBe('[d b] [c a]');
		expect(r.folder(f1)).toBeDefined();
	});

	it('dropping a member on its own folder or place changes nothing', () => {
		const r = rail(['a', 'b', 'c']);
		const id = r.group('a', 'b')!;
		expect(r.dropOn(c('b'), f(id))).toBe(false);
		expect(r.dropOn(c('b'), c('b'))).toBe(false);
		expect(show(r)).toBe('[a b] c');
	});

	it('at most fifty folders', () => {
		const ids = Array.from({ length: 120 }, (_, i) => 'c' + i);
		const r = rail(ids);
		for (let i = 0; i < MAX_FOLDERS; i++) expect(r.newFolder('c' + i)).not.toBeNull();
		expect(r.newFolder('c60')).toBeNull();
		expect(r.group('c60', 'c61')).toBeNull();
	});
});
