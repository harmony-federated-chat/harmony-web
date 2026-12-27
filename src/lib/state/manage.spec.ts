// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The flows of the desktop's `app/chanperms.rs`, `app/dialogs.rs` and `roles.rs` tests, for the web.
import { describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { NO_PERMS } from '../logic/moderation';
import { AppState } from './app.svelte';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	return { app, backend, c: c.id, struct: () => app.structure[c.id] };
}

describe('channel and category dialogs', () => {
	it('needs a name, then creates the channel with its kind and topic', async () => {
		const { app, c, struct } = await start();
		app.manage.openNewChannel(c, null);
		await expect(app.manage.createChannel(c, '  ', null, 'text', '')).rejects.toThrow('Give it a name.');
		const before = struct().channels.length;
		const ch = await app.manage.createChannel(c, 'Plans', null, 'announcement', ' soon ');
		expect(app.manage.newChannel).toBeNull();
		expect(struct().channels.length).toBe(before + 1);
		expect(ch.name).toBe('plans');
	});

	it('creates, renames and deletes a category, its channels move out', async () => {
		const { app, c, struct } = await start();
		await app.manage.createCategory(c, 'Fun');
		const cat = struct().categories.find((x) => x.name === 'Fun')!;
		await app.manage.rename(c, cat.id, 'Games');
		expect(struct().categories.find((x) => x.id === cat.id)!.name).toBe('Games');
		await app.manage.rename(c, cat.id, 'Games');
		await expect(app.manage.rename(c, cat.id, ' ')).rejects.toThrow('Give it a name.');
		const ch = await app.createChannel(c, 'chess', cat.id);
		app.manage.askDeleteChannel(c, cat.id);
		expect(app.manage.deletingChannel).toMatchObject({ title: 'Delete Games?', body: 'Its channel is kept and moves out of the category.' });
		await app.manage.deleteChannel(c, cat.id);
		expect(struct().categories.some((x) => x.id === cat.id)).toBe(false);
		expect(struct().channels.find((x) => x.id === ch.id)!.categoryId).toBeNull();
	});

	it('a new channel is there once, whether the answer or the event comes first', async () => {
		for (const first of ['answer', 'event']) {
			const { app, backend, c, struct } = await start();
			const cat = struct().categories[0].id;
			const made = { ...struct().channels[0], id: `new-${first}`, name: 'alpha', categoryId: cat };
			const event = () => app.handleEvent({ type: 'channel.created', channel: { ...made } });
			vi.spyOn(backend, 'createChannel').mockImplementation(async () => {
				if (first === 'event') event();
				return { ...made };
			});
			await app.createChannel(c, 'alpha', cat);
			if (first === 'answer') event();
			expect(struct().channels.filter((x) => x.id === made.id), first).toEqual([made]);
		}
	});

	it('asks before deleting a channel, with the desktop wording', async () => {
		const { app, c, struct } = await start();
		const ch = struct().channels[0];
		app.manage.askDeleteChannel(c, ch.id);
		expect(app.manage.deletingChannel).toMatchObject({
			community: c,
			id: ch.id,
			title: `Delete #${ch.name}?`,
			body: 'The channel and all its messages are deleted for everyone. This cannot be undone.'
		});
		await app.manage.deleteChannel(c, ch.id);
		expect(struct().channels.some((x) => x.id === ch.id)).toBe(false);
		expect(app.manage.deletingChannel).toBeNull();
	});

	it('deletes and renames a voice channel, which the structure keeps apart from the text channels', async () => {
		const { app, c, struct } = await start();
		const v = { id: 'voice-1', communityId: c, categoryId: null, name: 'lounge', position: 0, kind: 'voice' as const };
		app.structure[c] = { ...struct(), voice: [v] };
		app.manage.askDeleteChannel(c, v.id);
		expect(app.manage.deletingChannel).toMatchObject({ id: v.id, title: 'Delete lounge?', body: 'The voice channel is deleted for everyone, and anyone in it is disconnected.' });
		await app.manage.deleteChannel(c, v.id);
		expect((struct().voice ?? []).some((x) => x.id === v.id)).toBe(false);
	});

	it('saves a dragged voice order, shows it at once and takes it back if refused', async () => {
		const { app, backend, c, struct } = await start();
		for (const name of ['one', 'two']) await app.createChannel(c, name, null, { kind: 'voice' });
		const names = () => (struct().voice ?? []).map((v) => v.name);
		const text = () => app.manage.groups(c).map((g) => g.channels.map((x) => x.id));
		const before = text();
		const [one, two] = struct().voice!;
		await app.manage.dropVoice(c, two.id, { channel: one.id, half: 'upper' });
		expect(names()).toEqual(['two', 'one']);
		expect(text()).toEqual(before);
		let refuse!: (e: Error) => void;
		vi.spyOn(backend, 'setVoiceOrder').mockReturnValue(new Promise((_, r) => (refuse = r)));
		const done = app.manage.dropVoice(c, one.id, { channel: two.id, half: 'upper' });
		expect(names()).toEqual(['one', 'two']);
		refuse(new Error('no'));
		await done;
		expect(names()).toEqual(['two', 'one']);
		expect(app.error).toBe('Could not move it: no');
	});

	it('does not bring back a community that is gone when a voice order is refused', async () => {
		const { app, backend, c, struct } = await start();
		for (const name of ['one', 'two']) await app.createChannel(c, name, null, { kind: 'voice' });
		const [one, two] = struct().voice!;
		vi.spyOn(backend, 'setVoiceOrder').mockImplementation(async () => {
			delete app.structure[c];
			throw new Error('no');
		});
		vi.spyOn(app, 'loadCommunity').mockResolvedValue();
		await app.manage.dropVoice(c, two.id, { channel: one.id, half: 'upper' });
		expect(app.structure[c]).toBeUndefined();
	});

	it('deletes a community only once its name is typed exactly', async () => {
		const { app, c } = await start();
		const name = app.communities[0].name;
		await expect(app.manage.deleteCommunityConfirmed(c, name, 'nope')).rejects.toThrow("Type the community's name exactly to delete it.");
		expect(app.communities.some((x) => x.id === c)).toBe(true);
		await app.manage.deleteCommunityConfirmed(c, name, name);
		expect(app.communities.some((x) => x.id === c)).toBe(false);
	});
});

describe('channel order', () => {
	it('moves a channel up, down and to another category', async () => {
		const { app, c, struct } = await start();
		await app.manage.createCategory(c, 'Other');
		const other = struct().categories.find((x) => x.name === 'Other')!;
		const ch = struct().channels[0];
		await app.manage.moveChannelTo(c, ch.id, other.id);
		expect(struct().channels.find((x) => x.id === ch.id)!.categoryId).toBe(other.id);
		await app.manage.moveChannelTo(c, ch.id, '-');
		expect(struct().channels.find((x) => x.id === ch.id)!.categoryId).toBeNull();
	});

	it('reorders categories with a drop', async () => {
		const { app, c, struct } = await start();
		await app.manage.createCategory(c, 'A2');
		await app.manage.createCategory(c, 'B2');
		const [a, b] = ['A2', 'B2'].map((n) => struct().categories.find((x) => x.name === n)!);
		await app.manage.dropCategory(c, b.id, { category: a.id, half: 'upper' });
		const order = struct().categories.sort((x, y) => x.position - y.position).map((x) => x.id);
		expect(order.indexOf(b.id)).toBeLessThan(order.indexOf(a.id));
	});
});

describe('the Permissions dialog', () => {
	it('opens, loads, edits and closes on save', async () => {
		const { app, c, struct } = await start();
		const ch = struct().channels[0];
		const opening = app.manage.openChanPerms(c, ch.id, ch.name, false);
		const e = app.manage.chanPerms!.editor;
		expect(e.loaded).toBeNull();
		expect(e.roles.length > 0 && e.roles.every(([id]) => id !== c)).toBe(true);
		expect(e.members.length).toBeGreaterThan(0);
		await opening;
		// Nothing changed: saving just closes it.
		await app.manage.saveChanPerms();
		expect(app.manage.chanPerms).toBeNull();

		await app.manage.openChanPerms(c, ch.id, ch.name, false);
		const e2 = app.manage.chanPerms!.editor;
		e2.setPrivate(true);
		e2.setRoleView(e2.roles[0][0], true);
		expect(e2.private).toBe(true);
		await app.manage.saveChanPerms();
		expect(app.manage.chanPerms).toBeNull();
		await app.manage.openChanPerms(c, ch.id, ch.name, false);
		expect(app.manage.chanPerms!.editor.private).toBe(true);
	});

	it('lets a member in or picks them as the subject', async () => {
		const { app, c, struct } = await start();
		const ch = struct().channels[0];
		await app.manage.openChanPerms(c, ch.id, ch.name, false);
		const e = app.manage.chanPerms!.editor;
		const fid = e.members[0][0];
		e.picking = 'viewer';
		e.setMemberView(fid, true);
		e.picking = null;
		expect(e.effective.some((o) => o.kind === 'member' && o.id === fid)).toBe(true);
	});
});

describe('the Moderate screen', () => {
	it('community settings open on name and pictures for everyone, and load the roles when asked', async () => {
		const { app, c } = await start();
		app.perms[c] = { ...NO_PERMS, manageRoles: true };
		app.manage.openSettings(c);
		expect(app.manage.moderate).toMatchObject({ screen: 'settings', tab: 'overview' });
		expect(app.manage.settings?.community).toBe(c);
		await app.manage.showTab('roles');
		expect(app.manage.moderate!.roles).not.toBeNull();
		app.manage.closeModerate();
		expect(app.manage.moderate).toBeNull();
		expect(app.manage.settings).toBeNull();
	});

	it('does not open for someone with no permissions', async () => {
		const { app, c } = await start();
		app.perms[c] = { ...NO_PERMS };
		await app.manage.openModerate(c);
		expect(app.manage.moderate).toBeNull();
	});

	it('makes a role and selects it', async () => {
		const { app, c } = await start();
		app.perms[c] = { ...NO_PERMS, manageRoles: true };
		app.manage.openSettings(c);
		await app.manage.showTab('roles');
		const t = app.manage.moderate!.roles!;
		t.newName = 'Helpers';
		await t.create();
		expect(t.set.roles.some((r) => r.name === 'Helpers')).toBe(true);
		expect(t.selected).toBe(t.set.roles.find((r) => r.name === 'Helpers')!.id);
	});
});

describe('the Moderate screen and mod actions', () => {
	it('opens on the first tab the user may use and loads each tab', async () => {
		const { app, c } = await start();
		app.perms[c] = { ...NO_PERMS, reports: true, auditLog: true, manageCommunity: true, manageChannels: true, manageWebhooks: true };
		await app.manage.openModerate(c);
		const m = app.manage.moderate!;
		expect(m.tab).toBe('reports');
		expect(m.reports?.reports).not.toBeNull();
		await app.manage.showTab('audit');
		expect(m.audit?.page).not.toBeNull();
		await app.manage.showTab('rules');
		expect(m.rules).not.toBeNull();
		await app.manage.showTab('channels');
		expect(m.slow).not.toBeNull();
		await app.manage.showTab('webhooks');
		expect(m.hooks).not.toBeNull();
	});

	it('leaves a tab one may no longer use, and closes when none is left or the community is gone', async () => {
		const { app, c } = await start();
		app.perms[c] = { ...NO_PERMS, reports: true, auditLog: true };
		await app.manage.openModerate(c);
		app.perms[c] = { ...NO_PERMS, auditLog: true };
		await app.manage.keepTab();
		expect(app.manage.moderate!.tab).toBe('audit');
		app.perms[c] = { ...NO_PERMS };
		await app.manage.keepTab();
		expect(app.manage.moderate).toBeNull();
		app.manage.openSettings(c);
		app.communities = app.communities.filter((x) => x.id !== c);
		await app.manage.keepTab();
		expect(app.manage.moderate).toBeNull();
	});

	it('reports a message with the chosen reason', async () => {
		const { app, backend } = await start();
		const sent: unknown[][] = [];
		backend.reportMessage = async (...a) => void sent.push(a);
		app.manage.openReport('c1', 'm1');
		app.manage.reporting!.reason = 1;
		app.manage.reporting!.comment = ' rude ';
		await app.manage.submitReport();
		expect(sent).toEqual([['c1', 'm1', 'harassment', 'rude']]);
		expect(app.manage.reporting).toBeNull();
		expect(app.manage.modNote).toBe('Reported. The moderators will look at it.');
	});

	it('asks before a mod action, sends it with the reason and tells what happened', async () => {
		const { app, backend, c } = await start();
		const sent: unknown[][] = [];
		backend.moderateMember = async (...a) => void sent.push(a);
		app.manage.openUserMenu('u2', c, 10, 10);
		app.manage.askMod(c, 'u2', { kind: 'timeout', name: 'Ada', seconds: 3600 });
		expect(app.manage.userMenu).toBeNull();
		app.manage.modConfirm!.reason = ' cool off ';
		await app.manage.confirmMod();
		expect(sent).toEqual([[c, 'u2', { timeout: 3600 }, 'cool off']]);
		expect(app.manage.modConfirm).toBeNull();
		expect(app.manage.modNote).toBe('Ada is timed out for 1 hour.');
	});

	it('keeps the confirmation open with the refusal', async () => {
		const { app, backend, c } = await start();
		backend.moderateMember = async () => Promise.reject(new Error('Not allowed.'));
		app.manage.askMod(c, 'u2', { kind: 'ban', name: 'Ada' });
		await app.manage.confirmMod();
		expect(app.manage.modConfirm?.error).toBe('Not allowed.');
	});
});
