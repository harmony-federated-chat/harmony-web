// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The own profile's state and the rules of the screens (harmony-chat §2.11.7).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Backend } from '../backend/backend';
import type { OwnProfile } from '../backend/types';
import { panelSeen, seenBio } from '../logic/own-profile';
import { OwnProfileState } from './own-profile.svelte';

const own = (bio = 'Hi', more: Partial<OwnProfile> = {}): OwnProfile => ({
	displayName: 'Ann',
	fields: { name: '', bio, avatar: 'a.h', banner: '' },
	toConfirm: null,
	invalid: false,
	unsure: false,
	...more
});

/** An answer that comes when the test says so. */
function later<T>() {
	let give!: (v: T) => void;
	let fail!: (e: unknown) => void;
	const asked = new Promise<T>((yes, no) => ((give = yes), (fail = no)));
	return { asked, give, fail };
}

function state(backend: Partial<Backend>) {
	const account = { id: 'ann' };
	return { account, s: new OwnProfileState(backend as Backend, () => {}, () => account.id) };
}

describe('late answers', () => {
	it('a load from before a save does not put the old values back', async () => {
		const slow = later<OwnProfile>();
		const { s } = state({ myProfile: () => slow.asked, saveProfile: async () => own('New') });
		s.apply(own('Older'));
		const loading = s.load();
		await s.save({ bio: 'New' });
		slow.give(own('Old'));
		await loading;
		expect(s.profile?.fields.bio).toBe('New');
	});

	it('a load does not put back what was before news that came meanwhile', async () => {
		const slow = later<OwnProfile>();
		const { s } = state({ myProfile: () => slow.asked });
		const loading = s.load();
		s.apply(own('Hi', { toConfirm: { name: 'Ann B' } }));
		s.asking = true;
		slow.give(own('Hi'));
		await loading;
		expect(s.profile?.toConfirm).toEqual({ name: 'Ann B' });
		expect(s.asking).toBe(true);
	});

	it('what the screen showed before news came does not put the old values back', async () => {
		const slow = later<OwnProfile>();
		const { s } = state({ ownProfileShown: () => slow.asked });
		s.apply(own('Hi'));
		s.shown({ name: 'Ann' });
		s.apply(own('Hi', { toConfirm: { name: 'Ann B' } }));
		s.asking = true;
		slow.give(own('Hi'));
		await new Promise((r) => setTimeout(r, 0));
		expect(s.profile?.toConfirm).toEqual({ name: 'Ann B' });
		expect(s.asking).toBe(true);
	});

	it('after a sign-out nothing of the account before arrives', async () => {
		const loaded = later<OwnProfile>();
		const saved = later<OwnProfile>();
		const shown = later<OwnProfile>();
		const { s } = state({ myProfile: () => loaded.asked, saveProfile: () => saved.asked, ownProfileShown: () => shown.asked });
		s.apply(own());
		const loading = s.load();
		s.shown({ bio: 'Hi' });
		const saving = s.save({ bio: 'x' });
		s.reset();
		loaded.give(own('A'));
		saved.give(own('B'));
		shown.give(own('C'));
		await Promise.all([loading, saving]);
		await new Promise((r) => setTimeout(r, 0));
		expect(s.profile).toBeNull();
		expect(s.busy).toBe(false);
		expect(s.error).toBeNull();
	});

	it('an answer asked for by another account is dropped', async () => {
		const slow = later<OwnProfile>();
		const { s, account } = state({ myProfile: () => slow.asked });
		const loading = s.load();
		account.id = 'bob';
		slow.give(own());
		await loading;
		expect(s.profile).toBeNull();
	});
});

describe('a profile that could not be loaded', () => {
	it('is said to have failed, until a retry loads it', async () => {
		let up = false;
		const { s } = state({ myProfile: async () => (up ? own() : Promise.reject(new Error('down'))) });
		await s.load().catch(() => {});
		expect(s.failed).toBe(true);
		up = true;
		await s.load();
		expect(s.failed).toBe(false);
	});
});

describe('the question', () => {
	afterEach(() => vi.useRealTimers());
	const asked = (bio: string) => own(bio, { toConfirm: { bio } });

	it('cannot be answered for a moment after its values changed while it was open', async () => {
		vi.useFakeTimers();
		const confirm = vi.fn(async () => own());
		const { s } = state({ confirmProfile: confirm });
		s.apply(asked('One'));
		s.asking = true;
		expect(s.settling).toBe(false);
		s.apply(asked('Two'));
		expect(s.settling).toBe(true);
		expect(await s.confirm()).toBe(false);
		expect(confirm).not.toHaveBeenCalled();
		vi.advanceTimersByTime(2000);
		expect(s.settling).toBe(false);
		expect(await s.confirm()).toBe(true);
		expect(confirm).toHaveBeenCalledWith({ bio: 'Two' });
	});
});

describe('what counts as seen', () => {
	const el = (scrollHeight: number, covered = false) => ({ scrollHeight, clientHeight: 40, querySelector: () => (covered ? {} : null) });

	it('a bio on the card only when all of it can be read', () => {
		expect(seenBio(el(40), 'Hi')).toBe('Hi');
		expect(seenBio(el(80), 'Hi')).toBeNull();
		expect(seenBio(el(40, true), '||Hi||')).toBeNull();
	});

	it('name and picture on the account panel, when the name is not cut and the picture is loaded', () => {
		expect(panelSeen(own(), 'Ann', true, 'blob:1')).toEqual({ name: '', avatar: 'a.h' });
		expect(panelSeen(own(), 'Ann', false, undefined)).toEqual({});
		expect(panelSeen(own(), 'Somebody else', true, 'blob:1')).toEqual({ avatar: 'a.h' });
		expect(panelSeen(own('', { invalid: true }), 'ann', true, 'blob:1')).toEqual({});
	});
});
