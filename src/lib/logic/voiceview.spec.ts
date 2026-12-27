// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { callViewPath, clampPreview, isViewing, previewVisible, roundLayout, stageItems } from './voiceview';

describe('callViewPath', () => {
	it('is the channel route of a voice channel', () => {
		const structure = { c1: { voice: [{ id: 'v1' }] }, c2: { voice: [{ id: 'v2' }] } };
		expect(callViewPath('v2', structure, () => false)).toBe('/channels/c2/v2');
	});
	it('is the DM route with ?call for a DM call', () => {
		expect(callViewPath('d1', {}, (id) => id === 'd1')).toBe('/channels/@me/d1?call=1');
	});
	it('is null for an unknown channel', () => {
		expect(callViewPath('x', {}, () => false)).toBeNull();
	});
});

describe('isViewing / previewVisible', () => {
	it('the call view is open on the call route only', () => {
		expect(isViewing('/channels/c2/v2', '', '/channels/c2/v2')).toBe(true);
		expect(isViewing('/channels/c2/general', '', '/channels/c2/v2')).toBe(false);
		expect(isViewing('/channels/@me/d1', '?call=1', '/channels/@me/d1?call=1')).toBe(true);
		expect(isViewing('/channels/@me/d1', '', '/channels/@me/d1?call=1')).toBe(false);
	});
	it('the preview shows in a call with video, anywhere but the call view', () => {
		expect(previewVisible({ inCall: true, videoTiles: 1, viewing: false })).toBe(true);
		expect(previewVisible({ inCall: true, videoTiles: 1, viewing: true })).toBe(false);
		expect(previewVisible({ inCall: true, videoTiles: 0, viewing: false })).toBe(false);
		expect(previewVisible({ inCall: false, videoTiles: 1, viewing: false })).toBe(false);
	});
});

describe('stageItems', () => {
	const tile = (id: string, kind: 'camera' | 'screen', connectionId: string) => ({ id, kind, connectionId, fid: 'f' + connectionId });
	const m = (connectionId: string) => ({ fid: 'f' + connectionId, connectionId, name: connectionId });
	it('a screen share is the main item; people without video are avatar items', () => {
		const r = stageItems([tile('s', 'screen', 'a')], [m('a'), m('b')], null, null);
		expect(r.main).toEqual({ id: 's', kind: 'screen', connectionId: 'a', fid: 'fa' });
		expect(r.others.map((o) => [o.id, o.kind])).toEqual([['avatar:a', 'avatar'], ['avatar:b', 'avatar']]);
	});
	it('without any video the active speaker is the main avatar', () => {
		const r = stageItems([], [m('a'), m('b')], 'b', null);
		expect(r.main?.id).toBe('avatar:b');
		expect(r.others.map((o) => o.id)).toEqual(['avatar:a']);
	});
	it('a member with a camera tile has no avatar item', () => {
		const r = stageItems([tile('c', 'camera', 'a')], [m('a')], null, null);
		expect(r.main?.id).toBe('c');
		expect(r.others).toEqual([]);
	});
	it('empty room has no main', () => {
		expect(stageItems([], [], null, null)).toEqual({ main: null, others: [] });
	});
});

describe('roundLayout', () => {
	const wide = [1100, 600] as const;
	const narrow = [344, 560] as const;
	const of = (n: number, a: readonly [number, number]) => roundLayout(n, a[0], a[1]);
	it('one or two people are large', () => {
		expect(of(1, wide)).toEqual({ size: 128, cols: 1, scroll: false });
		expect(of(2, wide)).toEqual({ size: 128, cols: 2, scroll: false });
		expect(of(1, narrow)).toEqual({ size: 128, cols: 1, scroll: false });
		expect(of(2, narrow)).toEqual({ size: 128, cols: 2, scroll: false });
	});
	it('pictures get smaller as more come, in even rows', () => {
		expect(of(5, wide)).toEqual({ size: 96, cols: 5, scroll: false });
		expect(of(5, narrow)).toEqual({ size: 96, cols: 2, scroll: false });
		expect(of(12, wide)).toEqual({ size: 80, cols: 6, scroll: false });
		expect(of(12, narrow)).toEqual({ size: 64, cols: 3, scroll: false });
		expect(of(40, wide)).toEqual({ size: 56, cols: 10, scroll: false });
	});
	it('scrolls only when the smallest size does not fit', () => {
		expect(of(40, narrow)).toEqual({ size: 56, cols: 3, scroll: true });
	});
});

describe('clampPreview', () => {
	it('keeps the preview inside the area', () => {
		expect(clampPreview({ x: -10, y: 5 }, { w: 200, h: 120 }, { w: 800, h: 600 })).toEqual({ x: 0, y: 5 });
		expect(clampPreview({ x: 700, y: 590 }, { w: 200, h: 120 }, { w: 800, h: 600 })).toEqual({ x: 600, y: 480 });
	});
});
