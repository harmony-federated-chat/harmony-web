// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `chanlayout.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import {
	NO_CATEGORY,
	apply,
	dropAt,
	groupsOf,
	withPlacements,
	dropCategory,
	dropChannel,
	dropVoice,
	layout,
	moveCategory,
	moveChannel,
	moveChannelTo,
	removeCategory,
	removeChannel,
	type DropAt,
	type Group
} from './chanlayout';

const ch = (id: string) => ({ id, name: id });
const cat = (id: string, channels: string[]): Group => ({ id, name: id, channels: channels.map(ch) });
const ids = (cats: Group[]) => cats.map((c) => [c.id, c.channels.map((x) => x.id)] as const);
const order = (cats: Group[]) => cats.map((c) => c.id);
const sample = (): Group[] => [cat('-', ['lost']), cat('k1', ['a', 'b', 'c']), cat('k2', ['d'])];

describe('chanlayout', () => {
	it('moves a channel inside its category', () => {
		expect(ids(moveChannel(sample(), 'b', 'up')!)[1][1]).toEqual(['b', 'a', 'c']);
		expect(ids(moveChannel(sample(), 'b', 'down')!)[1][1]).toEqual(['a', 'c', 'b']);
	});

	it('leaves a channel at the edge or unknown', () => {
		expect(moveChannel(sample(), 'a', 'up')).toBeNull();
		expect(moveChannel(sample(), 'c', 'down')).toBeNull();
		expect(moveChannel(sample(), 'zz', 'down')).toBeNull();
	});

	it('sends a channel to the end of another category', () => {
		const out = moveChannelTo(sample(), 'a', 'k2')!;
		expect(ids(out)[1][1]).toEqual(['b', 'c']);
		expect(ids(out)[2][1]).toEqual(['d', 'a']);
		expect(moveChannelTo(sample(), 'a', 'k1')).toBeNull();
		expect(moveChannelTo(sample(), 'a', 'nope')).toBeNull();
	});

	it('makes the group without a category appear', () => {
		const out = moveChannelTo([cat('k1', ['a', 'b'])], 'a', NO_CATEGORY)!;
		expect(ids(out)).toEqual([
			['-', ['a']],
			['k1', ['b']]
		]);
	});

	it('drops the emptied loose group', () => {
		expect(order(moveChannelTo(sample(), 'lost', 'k2')!)).toEqual(['k1', 'k2']);
	});

	it('moves categories among themselves', () => {
		expect(order(moveCategory(sample(), 'k2', 'up')!)).toEqual(['-', 'k2', 'k1']);
		expect(moveCategory(sample(), 'k1', 'up')).toBeNull();
		expect(moveCategory(sample(), 'k2', 'down')).toBeNull();
		expect(moveCategory(sample(), '-', 'down')).toBeNull();
	});

	it('frees the channels of a deleted category', () => {
		const out = removeCategory(sample(), 'k1')!;
		expect(ids(out)[0]).toEqual(['-', ['lost', 'a', 'b', 'c']]);
		expect(ids(removeCategory([cat('k1', ['a'])], 'k1')!)).toEqual([['-', ['a']]]);
		expect(removeCategory(sample(), '-')).toBeNull();
	});

	it('removes a deleted channel', () => {
		expect(ids(removeChannel(sample(), 'lost')).length).toBe(2);
		expect(ids(removeChannel(sample(), 'b'))[1][1]).toEqual(['a', 'c']);
	});

	it('numbers loose channels, then categories', () => {
		const l = layout(sample());
		const get = (id: string) => l.find((p) => p.id === id)!;
		expect([get('lost').position, get('lost').parent]).toEqual([0, null]);
		expect([get('k1').position, get('k1').parent]).toEqual([1, null]);
		expect([get('k2').position, get('k2').parent]).toEqual([2, null]);
		expect([get('b').position, get('b').parent]).toEqual([1, 'k1']);
		expect(l.length).toBe(7);
	});

	it('applies what layout produced', () => {
		let moved = moveChannelTo(sample(), 'a', 'k2')!;
		moved = moveCategory(moved, 'k2', 'up')!;
		expect(ids(apply(sample(), layout(moved)))).toEqual(ids(moved));
	});

	it('drops a channel before or after another in its category', () => {
		const before = dropChannel(sample(), 'c', { channel: 'a', half: 'upper' });
		expect(ids(before!)[1][1]).toEqual(['c', 'a', 'b']);
		const after = dropChannel(sample(), 'a', { channel: 'b', half: 'lower' });
		expect(ids(after!)[1][1]).toEqual(['b', 'a', 'c']);
	});

	it('is none for a drop that changes nothing', () => {
		const stay: DropAt[] = [
			{ channel: 'a', half: 'lower' },
			{ channel: 'c', half: 'upper' },
			{ channel: 'b', half: 'upper' },
			{ channel: 'b', half: 'lower' }
		];
		for (const at of stay) expect(dropChannel(sample(), 'b', at)).toBeNull();
		expect(dropChannel(sample(), 'zz', { top: 'k1' })).toBeNull();
	});

	it('drops a channel into another category', () => {
		const out = dropChannel(sample(), 'b', { channel: 'd', half: 'upper' });
		expect(ids(out!)[2][1]).toEqual(['b', 'd']);
		const top = dropChannel(sample(), 'b', { top: 'k2' })!;
		expect(ids(top)[1][1]).toEqual(['a', 'c']);
		expect(ids(top)[2][1]).toEqual(['b', 'd']);
	});

	it('moves a channel first with the top of its own category', () => {
		expect(ids(dropChannel(sample(), 'c', { top: 'k1' })!)[1][1]).toEqual(['c', 'a', 'b']);
		expect(dropChannel(sample(), 'a', { top: 'k1' })).toBeNull();
	});

	it('creates or removes the group without a category on a drop', () => {
		const out = dropChannel([cat('k1', ['a', 'b'])], 'b', { top: NO_CATEGORY })!;
		expect(order(out)).toEqual(['-', 'k1']);
		expect(ids(out)[0][1]).toEqual(['b']);
		expect(ids(out)[1][1]).toEqual(['a']);
		const gone = dropChannel(sample(), 'lost', { top: 'k2' })!;
		expect(order(gone)).toEqual(['k1', 'k2']);
		expect(ids(gone)[1][1]).toEqual(['lost', 'd']);
	});

	it('drops a category before or after another', () => {
		expect(order(dropCategory(sample(), 'k2', { category: 'k1', half: 'upper' })!)).toEqual(['-', 'k2', 'k1']);
		expect(order(dropCategory(sample(), 'k1', { category: 'k2', half: 'lower' })!)).toEqual(['-', 'k2', 'k1']);
		expect(dropCategory(sample(), 'k1', { category: 'k2', half: 'upper' })).toBeNull();
		expect(dropCategory(sample(), 'k1', { category: 'k1', half: 'lower' })).toBeNull();
		expect(dropCategory(sample(), '-', { category: 'k2', half: 'lower' })).toBeNull();
	});

	it('follows the row and the half for the drop target', () => {
		const chan = { channel: 'a' };
		expect(dropAt(sample(), chan, { channel: 'd', in: 'k2' }, 'lower')).toEqual({ channel: 'd', half: 'lower' });
		// A header: the top of its list.
		expect(dropAt(sample(), chan, { header: 'k2' }, 'upper')).toEqual({ top: 'k2' });
		// The upper half of the first category's header, with no group yet: no category.
		const cats = [cat('k1', ['a']), cat('k2', ['b'])];
		expect(dropAt(cats, chan, { header: 'k1' }, 'upper')).toEqual({ top: NO_CATEGORY });
		expect(dropAt(cats, chan, { header: 'k1' }, 'lower')).toEqual({ top: 'k1' });
		// A category over a channel row counts as that row's category.
		const item = { category: 'k2' };
		expect(dropAt(sample(), item, { channel: 'a', in: 'k1' }, 'upper')).toEqual({ category: 'k1', half: 'upper' });
		// Never over the group without a category.
		expect(dropAt(sample(), item, { header: '-' }, 'upper')).toBeNull();
	});

	it('builds the sidebar list from a structure and back from placements', () => {
		const struct = {
			categories: [
				{ id: 'k2', name: 'k2', position: 2 },
				{ id: 'k1', name: 'k1', position: 1 }
			],
			channels: [
				{ id: 'd', name: 'd', categoryId: 'k2', position: 0 },
				{ id: 'b', name: 'b', categoryId: 'k1', position: 1 },
				{ id: 'a', name: 'a', categoryId: 'k1', position: 0 },
				{ id: 'lost', name: 'lost', categoryId: null, position: 0 }
			]
		};
		const groups = groupsOf(struct);
		expect(ids(groups)).toEqual([
			['-', ['lost']],
			['k1', ['a', 'b']],
			['k2', ['d']]
		]);
		const moved = moveChannelTo(groups, 'a', 'k2')!;
		expect(ids(groupsOf(withPlacements(struct, layout(moved))))).toEqual(ids(moved));
	});

	it('keeps a dragged voice channel in the voice list, and text channels out of it', () => {
		const groups = sample();
		expect(dropAt(groups, { voice: 'v2' }, { voice: 'v1' }, 'upper')).toEqual({ channel: 'v1', half: 'upper' });
		expect(dropAt(groups, { voice: 'v2' }, { channel: 'a', in: 'k1' }, 'upper')).toBeNull();
		expect(dropAt(groups, { voice: 'v2' }, { header: 'k1' }, 'lower')).toBeNull();
		expect(dropAt(groups, { channel: 'a' }, { voice: 'v1' }, 'upper')).toBeNull();
		expect(dropAt(groups, { category: 'k1' }, { voice: 'v1' }, 'upper')).toBeNull();
	});

	it('drops a voice channel before or after another', () => {
		const voice = [ch('v1'), ch('v2'), ch('v3')];
		const order = (v: { id: string }[] | null) => v?.map((c) => c.id);
		expect(order(dropVoice(voice, 'v3', { channel: 'v1', half: 'upper' }))).toEqual(['v3', 'v1', 'v2']);
		expect(order(dropVoice(voice, 'v1', { channel: 'v2', half: 'lower' }))).toEqual(['v2', 'v1', 'v3']);
		expect(dropVoice(voice, 'v1', { channel: 'v2', half: 'upper' })).toBeNull();
		expect(dropVoice(voice, 'v1', { channel: 'v1', half: 'lower' })).toBeNull();
		expect(dropVoice(voice, 'v1', { channel: 'a', half: 'lower' })).toBeNull();
	});
});
