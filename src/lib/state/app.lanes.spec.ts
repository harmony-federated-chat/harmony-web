// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The flows of the desktop's `app/extras.rs`, `app/lanes.rs` and `app/navigation.rs` tests, on
// the mock backend, with the lanes in a wide window and the page replaced by `main`.
import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { extraLane } from '../logic/lanes';
import type { Place } from '../logic/recent';
import { channelPath, dmPath } from '../logic/routes';
import { AppState } from './app.svelte';

function storage() {
	const m = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void m.set(k, v),
		removeItem: (k: string) => void m.delete(k),
		clear: () => m.clear()
	});
}

async function start() {
	storage();
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	const channels = app.structure[c.id].channels;
	const dms = app.dms;
	const ch = (i: number): Place => ({ community: c.id, channel: channels[i].id });
	const dm = (i: number): Place => ({ community: null, channel: dms[i].id });
	const went: string[] = [];
	app.lanes.width = 2400;
	app.lanes.navigate = (p) => {
		went.push(p);
		const [, , a, b] = p.split('/');
		app.lanes.enter(a === '@me' ? { community: null, channel: decodeURIComponent(b) } : { community: decodeURIComponent(a), channel: decodeURIComponent(b) });
	};
	app.lanes.enter(ch(0));
	return { app, ch, dm, went, c };
}

describe('extra lanes', () => {
	it('a DM opened from a channel opens beside it, never twice', async () => {
		const { app, ch, dm } = await start();
		app.lanes.openPlace(dm(0), 'auto');
		expect(app.lanes.main).toEqual(ch(0));
		expect(app.lanes.extras.list.map((x) => x.place)).toEqual([dm(0)]);
		app.lanes.openPlace(dm(0), 'auto');
		expect(app.lanes.extras.list).toHaveLength(1);
		expect(app.lanes.lanes.extras()).toEqual([[app.lanes.extras.list[0].id, false]]);
	});

	it('a DM opened on the DM screen becomes the main chat', async () => {
		const { app, dm, went } = await start();
		app.lanes.enter(dm(1));
		app.lanes.openPlace(dm(0), 'auto');
		expect(went.at(-1)).toBe(dmPath(dm(0).channel));
		expect(app.lanes.extras.list).toHaveLength(0);
	});

	it('Open as main chat swaps the extra with the main chat, keeping its place in the row', async () => {
		const { app, ch, dm, went } = await start();
		app.lanes.openPlace(dm(0), 'beside');
		app.lanes.openPlace(dm(1), 'beside');
		const first = app.lanes.extras.list[0].id;
		app.lanes.makeMain(first);
		expect(went.at(-1)).toBe(dmPath(dm(0).channel));
		expect(app.lanes.main).toEqual(dm(0));
		expect(app.lanes.extras.list.map((x) => x.place)).toEqual([ch(0), dm(1)]);
	});

	it('a plain click on an open lane makes it the main chat; the same click on the main chat does nothing', async () => {
		const { app, ch, dm } = await start();
		app.lanes.openPlace(ch(1), 'beside');
		app.lanes.openPlace(ch(1), 'click');
		expect(app.lanes.main).toEqual(ch(1));
		expect(app.lanes.extras.list.map((x) => x.place)).toEqual([ch(0)]);
		void dm;
	});

	it('opening an open lane again unfolds it and flashes it', async () => {
		const { app, dm } = await start();
		app.lanes.openPlace(dm(0), 'beside');
		const id = app.lanes.extras.list[0].id;
		app.lanes.collapse(extraLane(id));
		expect(app.lanes.lanes.extras()).toEqual([[id, true]]);
		app.lanes.openPlace(dm(0), 'beside');
		expect(app.lanes.lanes.extras()).toEqual([[id, false]]);
		expect(app.lanes.flash?.id).toBe(id);
	});

	it('closing an extra forgets it, and the side lanes follow the new main chat', async () => {
		const { app, ch, dm } = await start();
		app.lanes.open('pins');
		app.lanes.openPlace(dm(0), 'beside');
		const id = app.lanes.extras.list[0].id;
		app.lanes.makeMain(id);
		// The new main chat never had pins open; the lane that took the old chat's place stays.
		expect(app.lanes.lanes.isOpen('pins')).toBe(false);
		expect(app.lanes.lanes.extras()).toHaveLength(1);
		app.lanes.makeMain(app.lanes.extras.list[0].id);
		expect(app.lanes.main).toEqual(ch(0));
		expect(app.lanes.lanes.isOpen('pins')).toBe(true);
		app.lanes.close(extraLane(app.lanes.extras.list[0].id));
		expect(app.lanes.extras.list).toEqual([]);
		expect(app.lanes.lanes.extras()).toEqual([]);
	});

	it('the member list stays rightmost after a channel switch', async () => {
		const { app, ch, dm } = await start();
		app.lanes.open('pins');
		app.lanes.openPlace(dm(0), 'beside');
		app.lanes.enter(ch(1));
		const [x] = app.lanes.extras.list;
		expect(app.lanes.lanes.openLanes().at(-1)).toBe('members');
		expect(app.lanes.lanes.openLanes()).toContain(extraLane(x.id));
		app.lanes.enter(ch(0));
		expect(app.lanes.lanes.openLanes().at(-1)).toBe('members');
	});

	it('a conversation beside that is opened in the middle is closed beside', async () => {
		const { app, ch, dm } = await start();
		app.lanes.openPlace(dm(0), 'beside');
		app.lanes.openPlace(dm(1), 'beside');
		// Not through the lanes: a link, a notification, quick search.
		app.lanes.enter(dm(0));
		expect(app.lanes.extras.list.map((x) => x.place)).toEqual([dm(1)]);
		expect(app.lanes.lanes.extras()).toHaveLength(1);
		app.lanes.enter(ch(0));
		expect(app.lanes.extras.list.map((x) => x.place)).toEqual([dm(1)]);
		expect(app.lanes.lanes.extras()).toHaveLength(1);
	});

	it('what was left beside is not restored next to the same conversation in the middle', async () => {
		const { app, dm } = await start();
		app.lanes.openPlace(dm(0), 'beside');
		app.lanes.enter(dm(1));
		const again = new AppState(app.backend);
		await again.init();
		again.lanes.enter(dm(0));
		again.lanes.load(again.meId!);
		expect(again.lanes.extras.list).toEqual([]);
	});

	// S8: she wrote first, the real conversation is open, and then the draft to her is sent.
	it('a draft that turns out to be a conversation shown already does not put it in two places', async () => {
		const { app, ch, dm } = await start();
		for (const other of ['in the middle', 'beside']) {
			app.lanes.openPlace(dm(0), 'beside');
			if (other === 'beside') app.lanes.openPlace(dm(1), 'beside');
			else app.lanes.enter(dm(1));
			app.lanes.draftStarted(dm(0).channel, dm(1).channel);
			const beside = app.lanes.extras.list.map((x) => x.place);
			expect(beside).toEqual(other === 'beside' ? [dm(1)] : []);
			expect(app.lanes.lanes.extras()).toHaveLength(beside.length);
			app.lanes.enter(ch(0));
		}
	});

	it('two people have no member list, a group has one', async () => {
		const { app, ch } = await start();
		const of = (kind: string): Place => ({ community: null, channel: app.dms.find((d) => d.kind === kind)!.id });
		const placed = () => app.lanes.placed.map((p) => p.lane);
		app.lanes.enter(of('dm'));
		expect(placed()).not.toContain('members');
		app.lanes.enter(of('group'));
		expect(placed()).toContain('members');
		app.lanes.enter(of('dm'));
		app.lanes.enter(ch(0));
		expect(placed()).toContain('members');
	});

	it('the extra chats are saved and restored, missing ones dropped', async () => {
		const { app, dm } = await start();
		app.lanes.openPlace(dm(0), 'beside');
		app.lanes.openPlace(dm(1), 'beside');
		app.lanes.collapse(extraLane(app.lanes.extras.list[1].id));
		const saved = localStorage.getItem('harmony.lanes.' + app.meId)!;
		expect(saved).toContain(dm(0).channel);
		// A DM that is gone is dropped on the next start.
		const gone = JSON.parse(saved);
		gone.extras.push({ id: 99, community: null, channel: 'vanished', collapsed: false });
		localStorage.setItem('harmony.lanes.' + app.meId, JSON.stringify(gone));
		app.lanes.load(app.meId!);
		expect(app.lanes.extras.list.map((x) => x.place.channel)).toEqual([dm(0).channel, dm(1).channel]);
		expect(app.lanes.lanes.extras().map(([, c]) => c)).toEqual([false, true]);
	});

	it('a window too narrow for lanes keeps one view: a DM opens as the main chat', async () => {
		const { app, dm, went } = await start();
		app.lanes.width = 800;
		app.lanes.openPlace(dm(0), 'auto');
		expect(went.at(-1)).toBe(dmPath(dm(0).channel));
		expect(app.lanes.extras.list).toHaveLength(0);
		app.lanes.toggle('pins');
		expect(app.lanes.panel).toBe('pins');
		app.lanes.toggle('pins');
		expect(app.lanes.panel).toBeNull();
	});
});

describe('back and forward, recent places', () => {
	it('back goes to the previous place and forward returns', async () => {
		const { app, ch } = await start();
		const steps: number[] = [];
		app.nav.go = (d) => steps.push(d);
		const a = channelPath(ch(0).community!, ch(0).channel);
		const b = channelPath(ch(1).community!, ch(1).channel);
		app.nav.landed(a);
		app.nav.landed(b);
		expect(app.nav.canBack).toBe(true);
		app.nav.back();
		expect(steps).toEqual([-1]);
		app.nav.landed(a, -1);
		expect(app.nav.canForward).toBe(true);
		app.nav.forward();
		expect(steps).toEqual([-1, 1]);
		app.nav.landed(b, 1);
		expect(app.nav.canForward).toBe(false);
	});

	it('a deleted conversation is skipped, and with no history back does nothing', async () => {
		const { app, ch } = await start();
		const steps: number[] = [];
		app.nav.go = (d) => steps.push(d);
		app.nav.back();
		expect(steps).toEqual([]);
		const a = channelPath(ch(0).community!, ch(0).channel);
		app.nav.landed(a);
		app.nav.landed(channelPath(ch(0).community!, 'deleted'));
		app.nav.landed(channelPath(ch(1).community!, ch(1).channel));
		app.nav.back();
		expect(steps).toEqual([-2]);
	});

	it('keeps the places opened last, per account, for the empty quick search', async () => {
		const { app, ch, dm } = await start();
		app.nav.landed(channelPath(ch(0).community!, ch(0).channel));
		app.nav.landed(dmPath(dm(0).channel));
		app.nav.landed(channelPath(ch(1).community!, ch(1).channel));
		app.lanes.enter(ch(1));
		expect(app.nav.recents().map((h) => h.target)).toEqual([dm(0), ch(0)]);
		expect(app.nav.search('').map((h) => h.target)).toEqual([dm(0), ch(0)]);
		expect(localStorage.getItem('harmony.recent.' + app.meId)).toContain(dm(0).channel);
		// Picking a DM while in a channel opens it beside.
		app.nav.searchOpen = true;
		app.nav.pick(app.nav.search('')[0]);
		expect(app.nav.searchOpen).toBe(false);
		expect(app.lanes.extras.list.map((x) => x.place)).toEqual([dm(0)]);
	});
});
