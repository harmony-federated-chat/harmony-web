// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Ported from the desktop's `lanes.rs` tests.
import { describe, expect, it } from 'vitest';
import {
	addable,
	CHROME,
	EXTRA_WIDTH,
	extraLane as ex,
	LaneDrag,
	Lanes,
	MAX_WIDTH,
	Memory,
	MIN_CHAT,
	MIN_WIDTH,
	plusDot,
	room,
	STRIP,
	defaultWidth,
	Widths,
	type Lane
} from './lanes';

const lanes = (open: Lane[]) => {
	const l = new Lanes();
	l.close('members');
	for (const x of open) l.open(x);
	return l;
};
const shown = (l: Lanes, w: number) => l.layout(w).map((p) => [p.lane, p.collapsed]);
const w = defaultWidth;

describe('lanes', () => {
	it('extras open in order, left of the member list', () => {
		const l = lanes(['pins', 'members']);
		l.open(ex(1));
		l.open(ex(2));
		expect(l.openLanes()).toEqual(['pins', ex(1), ex(2), 'members']);
		l.open('threads');
		expect(l.openLanes()).toEqual(['pins', 'threads', ex(1), ex(2), 'members']);
		l.close(ex(1));
		expect(l.extras()).toEqual([[2, false]]);
	});

	it('opening an open extra unfolds it in place', () => {
		const l = lanes([]);
		l.open(ex(1));
		l.open(ex(2));
		l.collapse(ex(1));
		expect(l.extras()).toEqual([
			[1, true],
			[2, false]
		]);
		l.open(ex(1));
		expect(l.extras()).toEqual([
			[1, false],
			[2, false]
		]);
	});

	it('the least recently used folds first, extras and side lanes alike', () => {
		const l = lanes(['pins']);
		l.open(ex(1));
		l.open(ex(2));
		l.open('pins');
		const width = MIN_CHAT + 3 * STRIP + (EXTRA_WIDTH - STRIP) + (w('pins') - STRIP);
		expect(shown(l, width)).toEqual([
			['pins', false],
			[ex(1), true],
			[ex(2), false]
		]);
		expect(shown(l, 3000).every(([, c]) => !c)).toBe(true);
		expect(shown(lanes([ex(1)]), 100)).toEqual([[ex(1), false]]);
	});

	it('an extra has its own width that goes with it', () => {
		const l = lanes([]);
		l.open(ex(1));
		expect(l.width(ex(1))).toBe(EXTRA_WIDTH);
		l.resize(ex(1), 500, room(3000));
		expect(l.width(ex(1))).toBe(500);
		expect(l.width(ex(2))).toBe(EXTRA_WIDTH);
		expect(Widths.from(JSON.parse(JSON.stringify(l.widths))).toJSON()).toEqual(l.widths.toJSON());
		l.close(ex(1));
		expect(l.widths.of(ex(1))).toBeUndefined();
	});

	it('extras stay when the channel changes and are not kept per channel', () => {
		const m = new Memory();
		const inA = lanes(['pins']);
		inA.open(ex(1));
		m.remember('a', inA);
		const now = lanes([]);
		now.open(ex(7));
		now.collapse(ex(7));
		const r = m.restore('a', now);
		expect(r.openLanes()).toEqual(['pins', ex(7)]);
		expect(r.extras()).toEqual([[7, true]]);
		expect(m.restore('b', now).extras()).toEqual([[7, true]]);
		const more = inA.clone();
		more.open(ex(2));
		expect(m.remember('a', more)).toBe(false);
	});

	it('the saved extras round trip and old files load', () => {
		const m = new Memory();
		m.extras = [{ id: 3, community: 'g', channel: 'c', collapsed: true }];
		expect(Memory.from(JSON.parse(JSON.stringify(m))).extras).toEqual(m.extras);
		expect(Memory.from({ by_channel: {} }).extras).toEqual([]);
	});

	it('the plus menu lists the closed lanes of the channel kind', () => {
		expect(addable(lanes([]), 'text')).toEqual(['pins', 'threads', 'members']);
		expect(addable(lanes(['threads']), 'text')).toEqual(['pins', 'members']);
		expect(addable(lanes(['pins', 'members']), 'text')).toEqual(['threads']);
		const l = lanes(['pins']);
		l.collapse('pins');
		expect(addable(l, 'text')).toEqual(['threads', 'members']);
		expect(addable(lanes([]), 'forum')).toEqual(['pins', 'members']);
		expect(addable(lanes([]), 'dm')).toEqual(['pins']);
	});

	it('with every lane open the plus is hidden', () => {
		expect(addable(lanes(['pins', 'threads', 'members']), 'text')).toEqual([]);
		expect(addable(lanes(['pins']), 'dm')).toEqual([]);
		expect(addable(lanes(['pins', 'members']), 'forum')).toEqual([]);
	});

	it('the plus carries the threads dot only while the lane is closed', () => {
		expect(plusDot(lanes([]), 'text', 2)).toBe(true);
		expect(plusDot(lanes([]), 'text', 0)).toBe(false);
		expect(plusDot(lanes(['threads']), 'text', 2)).toBe(false);
		expect(plusDot(lanes([]), 'forum', 2)).toBe(false);
		expect(plusDot(lanes([]), 'dm', 2)).toBe(false);
	});

	it('a collapsed lane is not shown, so its button offers to show it', () => {
		const l = lanes(['members']);
		expect(l.isShown('members', 2000)).toBe(true);
		l.collapse('members');
		expect(l.isOpen('members')).toBe(true);
		expect(l.isShown('members', 2000)).toBe(false);
		const m = lanes(['members', 'pins', 'threads']);
		expect(m.isShown('members', MIN_CHAT + w('threads'))).toBe(false);
		expect(lanes([]).isShown('members', 2000)).toBe(false);
	});

	it('starts with only the members', () => {
		const l = new Lanes();
		expect(l.openLanes()).toEqual(['members']);
		expect(l.isOpen('members') && !l.isOpen('pins')).toBe(true);
	});

	it('lanes open in order with members last', () => {
		const l = new Lanes();
		l.open('pins');
		l.open('threads');
		expect(l.openLanes()).toEqual(['pins', 'threads', 'members']);
		l.close('members');
		l.open('members');
		expect(l.openLanes()).toEqual(['pins', 'threads', 'members']);
		l.open(ex(7));
		expect(l.openLanes()).toEqual(['pins', 'threads', ex(7), 'members']);
	});

	it('extras carried to another channel stay left of the member list', () => {
		const m = new Memory();
		m.remember('b', lanes(['members']));
		const now = lanes(['members']);
		now.open(ex(1));
		now.open(ex(2));
		m.remember('a', now);
		expect(m.restore('b', now).openLanes()).toEqual([ex(1), ex(2), 'members']);
	});

	it('opening twice keeps one lane; close is idempotent', () => {
		const l = lanes(['pins']);
		l.open('pins');
		expect(l.openLanes()).toEqual(['pins']);
		const k = lanes(['pins', 'threads']);
		k.close('pins');
		k.close('pins');
		expect(k.openLanes()).toEqual(['threads']);
	});

	it('toggle opens then closes when there is room', () => {
		const l = lanes([]);
		l.toggle('pins', 1600);
		expect(l.isOpen('pins')).toBe(true);
		l.toggle('pins', 1600);
		expect(l.isOpen('pins')).toBe(false);
	});

	it('toggle expands a collapsed lane instead of closing it', () => {
		const l = lanes(['pins']);
		l.collapse('pins');
		l.toggle('pins', 1600);
		expect(shown(l, 1600)).toEqual([['pins', false]]);
	});

	it('toggle expands an auto-collapsed lane', () => {
		const l = lanes(['threads', 'pins']);
		const width = MIN_CHAT + w('pins') + STRIP;
		expect(shown(l, width)).toEqual([
			['threads', true],
			['pins', false]
		]);
		l.toggle('threads', width);
		expect(l.isOpen('threads')).toBe(true);
		expect(shown(l, width)).toEqual([
			['threads', false],
			['pins', true]
		]);
	});

	it('everything fits in a wide window', () => {
		expect(shown(lanes(['threads', 'pins', 'members']), 1600)).toEqual([
			['threads', false],
			['pins', false],
			['members', false]
		]);
	});

	it('the least recently used lane collapses first', () => {
		const l = lanes(['threads', 'pins', 'members']);
		const width = MIN_CHAT + w('threads') + w('pins') + w('members') - 1;
		expect(shown(l, width)).toEqual([
			['threads', true],
			['pins', false],
			['members', false]
		]);
	});

	it('members go before others when tied', () => {
		const l = new Lanes();
		l.open('pins');
		l.open('threads');
		const width = MIN_CHAT + w('threads') + w('pins') + STRIP;
		expect(shown(l, width)).toEqual([
			['pins', false],
			['threads', false],
			['members', true]
		]);
	});

	it('manual collapse is respected and never re-expanded', () => {
		const l = lanes(['threads', 'pins']);
		l.collapse('threads');
		expect(shown(l, 3000)).toEqual([
			['threads', true],
			['pins', false]
		]);
		expect(l.layout(3000)[0].auto).toBe(false);
	});

	it('auto-collapsed lanes come back when the window grows', () => {
		const l = lanes(['threads', 'pins']);
		const p = l.layout(MIN_CHAT + w('pins') + STRIP);
		expect(p[0].collapsed && p[0].auto).toBe(true);
		expect(shown(l, 1600)).toEqual([
			['threads', false],
			['pins', false]
		]);
	});

	it('the newest lane is expanded even in a tiny window', () => {
		expect(shown(lanes(['threads', 'pins']), 300)).toEqual([
			['threads', true],
			['pins', false]
		]);
	});

	it('opening in a full window collapses the oldest other lane', () => {
		const l = lanes(['threads', 'members']);
		const width = MIN_CHAT + w('threads') + w('members');
		expect(shown(l, width)).toEqual([
			['threads', false],
			['members', false]
		]);
		l.open('pins');
		expect(shown(l, width)).toEqual([
			['threads', true],
			['pins', false],
			['members', true]
		]);
	});

	it('a forum has a thread lane only for an open post', () => {
		const l = lanes(['threads', 'pins']);
		l.settle(false, false);
		expect(l.isOpen('threads')).toBe(true);
		l.settle(true, true);
		expect(l.isOpen('threads')).toBe(true);
		l.settle(true, false);
		expect(l.openLanes()).toEqual(['pins']);
	});

	it('the window minus the rail and list is the room', () => {
		expect(room(1000)).toBe(1000 - CHROME);
	});

	it('collapse of a closed lane does nothing', () => {
		const l = lanes([]);
		l.collapse('pins');
		expect(l.isOpen('pins')).toBe(false);
	});

	it('memory restores what was left in a channel', () => {
		const m = new Memory();
		const inA = lanes(['threads', 'members']);
		inA.collapse('threads');
		m.remember('a', inA);
		expect(m.restore('a', new Lanes()).toJSON()).toEqual(inA.toJSON());
		const now = lanes(['pins', 'threads']);
		now.close('members');
		expect(m.restore('b', now).openLanes()).toEqual([]);
		const now2 = lanes(['pins', 'threads', 'members']);
		now2.collapse('members');
		const r = m.restore('b', now2);
		expect(r.openLanes()).toEqual(['members']);
		expect(shown(r, 3000)).toEqual([['members', true]]);
	});

	it('memory round trips through json and survives garbage', () => {
		const m = new Memory();
		m.remember('a', lanes(['pins']));
		const back = Memory.from(JSON.parse(JSON.stringify(m)));
		expect(JSON.stringify(back)).toBe(JSON.stringify(m));
		expect(JSON.stringify(Memory.from({}))).toBe(JSON.stringify(new Memory()));
		expect(JSON.stringify(Memory.from('junk'))).toBe(JSON.stringify(new Memory()));
	});

	it('a dragged width is clamped to the limits', () => {
		const l = lanes(['pins']);
		l.resize('pins', 50, room(3000));
		expect(l.width('pins')).toBe(MIN_WIDTH);
		l.resize('pins', 5000, room(3000));
		expect(l.width('pins')).toBe(MAX_WIDTH);
		l.resize('pins', 350, room(3000));
		expect(l.width('pins')).toBe(350);
		expect(l.width('threads')).toBe(320);
	});

	it('a lane never takes the chats minimum', () => {
		const l = lanes(['pins']);
		l.resize('pins', 600, MIN_CHAT + 450);
		expect(l.width('pins')).toBe(450);
		const k = lanes(['members', 'pins']);
		k.collapse('members');
		k.resize('pins', 600, MIN_CHAT + 450);
		expect(k.width('pins')).toBe(450 - STRIP);
	});

	it('layout uses the custom width; reset brings back the default', () => {
		const l = lanes(['members', 'pins']);
		l.resize('pins', 500, room(3000));
		const width = MIN_CHAT + w('pins') + w('members');
		expect(shown(l, width)).toEqual([
			['pins', false],
			['members', true]
		]);
		l.resetWidth('pins');
		expect(l.width('pins')).toBe(w('pins'));
		expect(shown(l, width)).toEqual([
			['pins', false],
			['members', false]
		]);
	});

	it("dragging a strip's edge left unfolds the lane at the dragged width", () => {
		const r = room(3000);
		const l = lanes(['threads', 'pins']);
		l.collapse('threads');
		let d = l.press('threads', 800, r);
		l.drag(d, 795, r);
		expect(l.isShown('threads', r)).toBe(false);
		l.drag(d, 500, r);
		expect(l.isShown('threads', r)).toBe(true);
		expect(l.width('threads')).toBe(STRIP + 300);
		d = l.press('pins', 900, r);
		l.drag(d, 850, r);
		expect(l.width('pins')).toBe(350);
	});

	it('unfolding by drag keeps the edge under the pointer when a neighbour folds', () => {
		const r = MIN_CHAT + 400;
		const l = lanes(['threads', 'members']);
		expect(!l.isShown('threads', r) && l.isShown('members', r)).toBe(true);
		const d = l.press('threads', 1000, r);
		l.drag(d, 900, r);
		expect(l.isShown('threads', r) && !l.isShown('members', r)).toBe(true);
		const end = 1000 + STRIP + 220;
		expect(end - STRIP - l.width('threads')).toBe(900);
		l.drag(d, 880, r);
		expect(end - STRIP - l.width('threads')).toBe(880);
	});

	it('dragging the left edge left widens the lane', () => {
		const d = new LaneDrag('pins', 800, 300);
		expect(d.widthAt(800)).toBe(300);
		expect(d.widthAt(700)).toBe(400);
		expect(d.widthAt(850)).toBe(250);
	});

	it('widths are kept across channels and round trip', () => {
		const cur = lanes(['pins']);
		cur.resize('pins', 420, room(3000));
		const m = new Memory();
		m.remember('a', cur);
		m.widths = cur.widths.clone();
		expect(m.restore('a', cur).width('pins')).toBe(420);
		expect(m.restore('b', cur).width('pins')).toBe(420);
		const back = Memory.from(JSON.parse(JSON.stringify(m)));
		expect(back.widths.of('pins')).toBe(420);
		expect(Memory.from({ by_channel: {} }).widths.toJSON()).toEqual({});
	});
});
