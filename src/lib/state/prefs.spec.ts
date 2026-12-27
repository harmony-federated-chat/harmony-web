// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The flows of the desktop's `app/notif.rs`, `app/rail.rs`, `app/dms.rs` and the pinned channels
// of `state.rs`, for the web.
import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

const stored = vi.hoisted(() => ({ unreadable: false, forgotten: 0 }));
vi.mock('../logic/push-setting', async (original) => {
	const real = await original<typeof import('../logic/push-setting')>();
	return { ...real, clearTold: async () => void stored.forgotten++, readPushChoice: () => (stored.unreadable ? Promise.reject(new Error('broken')) : real.readPushChoice()) };
});

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	return { app, backend, c: c.id, channels: () => app.structure[c.id].channels };
}

describe('pinned channels', () => {
	it('pins keep their order, are saved and survive a reload', async () => {
		const { app, backend, c, channels } = await start();
		const [a, b] = channels();
		await app.prefs.pinChannel(c, b.id);
		await app.prefs.pinChannel(c, a.id);
		expect(app.prefs.pinnedChannels(c).map((x) => x.id)).toEqual([b.id, a.id]);
		await app.prefs.movePinned(c, a.id, 'up');
		expect((await backend.loadPinnedChannels())[c]).toEqual([a.id, b.id]);
		await app.prefs.unpinChannel(c, a.id);
		expect(app.prefs.isPinnedChannel(c, a.id)).toBe(false);
		expect((await backend.loadPinnedChannels())[c]).toEqual([b.id]);
	});

	it('a pin of a channel that is gone does not show', async () => {
		const { app, c } = await start();
		app.prefs.pinned[c] = ['gone'];
		expect(app.prefs.pinnedChannels(c)).toEqual([]);
	});
});

describe('notification settings', () => {
	it('a muted channel loses its unread badge but not its mentions', async () => {
		const { app, c, channels } = await start();
		const ch = channels()[0];
		app.readStates[ch.id] = { conversationId: ch.id, lastReadId: null, unread: 4, mentions: 1 };
		expect(app.unreadFor(ch.id)).toMatchObject({ unread: 4, mentions: 1 });
		const total = app.communityUnread(c).unread;
		await app.prefs.chooseNotification('channel', ch.id, { mute: 'forever' });
		expect(app.unreadFor(ch.id)).toMatchObject({ unread: 0, mentions: 1 });
		expect(app.communityUnread(c).unread).toBe(total - 4);
		await app.prefs.chooseNotification('channel', ch.id, 'unmute');
		expect(app.unreadFor(ch.id).unread).toBe(4);
		await app.prefs.chooseNotification('channel', ch.id, { level: 'none' });
		expect(app.unreadFor(ch.id).unread).toBe(0);
		await app.prefs.chooseNotification('channel', ch.id, { level: null });
		expect(app.unreadFor(ch.id).unread).toBe(4);
	});

	it('a change from another device applies', async () => {
		const { app, channels } = await start();
		const ch = channels()[0];
		app.handleEvent({ type: 'notif.changed', scope: 'channel', id: ch.id, level: 'none', mutedUntil: null });
		expect(app.prefs.notif.channel(ch.id).level).toBe('none');
	});
});

describe('the rail', () => {
	it('an arrangement is saved and a community that arrives is added at the end', async () => {
		const { app, backend } = await start();
		const ids = app.communities.map((x) => x.id);
		expect(app.prefs.rail.entries.map((e) => ('community' in e ? e.community : ''))).toEqual(ids);
		await app.prefs.railAction({ newFolder: ids[0] });
		const saved = await backend.loadRail();
		expect(saved.some((e) => 'folder' in e && e.folder.communities.includes(ids[0]))).toBe(true);
		const folder = app.prefs.rail.entries.find((e) => 'folder' in e);
		if (!folder || !('folder' in folder)) throw new Error('no folder');
		await app.prefs.railAction({ dissolve: folder.folder.id });
		expect((await backend.loadRail()).every((e) => 'community' in e)).toBe(true);
	});

	it('a rename trims, and an empty name clears it', async () => {
		const { app, backend } = await start();
		const first = app.communities[0].id;
		await app.prefs.railAction({ newFolder: first });
		const f = app.prefs.rail.folderOf(first)!;
		await app.prefs.railAction({ rename: f.id });
		app.prefs.folderName!.name = '  Games ';
		await app.prefs.saveFolderName();
		expect(app.prefs.rail.folder(f.id)!.name).toBe('Games');
		expect((await backend.loadRail()).find((e) => 'folder' in e && e.folder.id === f.id)).toMatchObject({ folder: { name: 'Games' } });
	});
});

describe('read receipts and privacy', () => {
	it('the setting and a DM override are saved', async () => {
		const { app, backend } = await start();
		await app.prefs.setReceipts(false);
		expect((await backend.receiptSettings()).send).toBe(false);
		await app.prefs.setDmReceipts('d1', true);
		expect(app.prefs.receipts.sendsIn('d1')).toBe(true);
		await app.prefs.setDmReceipts('d1', null);
		expect(app.prefs.receipts.sendsIn('d1')).toBe(false);
	});

	it('who can message me, per community', async () => {
		const { app, c } = await start();
		await app.prefs.openPrivacy();
		expect(app.prefs.privacy?.value?.dmFrom).toBe('nobody');
		await app.prefs.setDmFrom('community');
		await app.prefs.setCommunityDms(c, false);
		expect(app.prefs.privacy?.value).toEqual({ dmFrom: 'community', communities: { [c]: false } });
	});

	it('personal invite links are made and revoked', async () => {
		const { app } = await start();
		await app.prefs.openInvites();
		expect(app.prefs.invites?.list).toEqual([]);
		await app.prefs.newInvite();
		const [link] = app.prefs.invites!.list!;
		expect(link.link).toContain(link.code);
		await app.prefs.revokeInvite(link.code);
		expect(app.prefs.invites?.list).toEqual([]);
	});
});

describe('what notifications say', () => {
	it('is nothing when the stored choice cannot be read', async () => {
		const { app } = await start();
		expect(app.prefs.pushChoice).toBe('message');
		stored.unreadable = true;
		await app.prefs.refreshPush();
		expect(app.prefs.pushChoice).toBe('nothing');
		stored.unreadable = false;
	});
});

describe('what notifications told of', () => {
	it('is forgotten at the sign-out, also one from elsewhere', async () => {
		const { app } = await start();
		stored.forgotten = 0;
		app.handleEvent({ type: 'session.ended', message: 'gone' });
		expect(stored.forgotten).toBe(1);
		await app.logout();
		expect(stored.forgotten).toBeGreaterThan(1);
	});
});
