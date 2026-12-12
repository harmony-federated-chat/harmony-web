// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `account.rs` tests for the create dialog's notice and check.
import { describe, expect, it } from 'vitest';
import type { CreationCheck } from '../backend/types';
import { CreateCommunityForm, hostingNotice } from './creation.svelte';

const check = (host: string, allowed = true, note = ''): CreationCheck => ({ allowed, note, host });

describe('hosting notice', () => {
	it('names the host and says who controls membership', () => {
		const n = hostingNotice('chat.example.org', false);
		expect(n.startsWith('chat.example.org will host this community.')).toBe(true);
		expect(n).toContain('end-to-end encrypted');
		expect(n).toContain('controls who can join');
		expect(n).toContain('Only create communities on a server you trust.');
	});

	it('calls the own server that', () => {
		const n = hostingNotice('home.example.org', true);
		expect(n.startsWith('Your server, home.example.org, will host this community.')).toBe(true);
		expect(n).toContain('you or the people who run it');
		expect(n).not.toContain('Only create communities on a server you trust.');
	});

	it('still gives a notice for a host not chosen yet', () => {
		expect(hostingNotice('', false).startsWith('The server you choose will host this community.')).toBe(true);
		expect(hostingNotice('  ', true).startsWith('Your server will host this community.')).toBe(true);
	});
});

describe('the create dialog', () => {
	it('follows the chosen place', () => {
		const f = new CreateCommunityForm(async (h) => check(h ?? 'home.example.org'), async () => {});
		f.homeChecked(check('home.example.org'));
		expect(f.notice).toBe(hostingNotice('home.example.org', true));
		f.setOther(true);
		expect(f.notice).toBe(hostingNotice('', false));
		f.host = ' Chat.Example.org ';
		expect(f.notice).toBe(hostingNotice('chat.example.org', false));
	});

	it('is blocked when the home server does not allow it', () => {
		const f = new CreateCommunityForm(async () => check('h'), async () => {});
		f.homeChecked(check('home.example.org', false, 'Only administrators of this server can create communities here.'));
		expect(f.blocked).toBe(true);
		expect(f.verdict?.note).toContain('Only administrators');
		f.name = 'x';
		expect(f.canSubmit).toBe(false);
	});

	it('checks another server and ignores an answer for a host no longer typed', async () => {
		const f = new CreateCommunityForm(async (h) => check(h ?? '', h === 'ok.example.org', h === 'ok.example.org' ? '' : 'Refuses.'), async () => {});
		f.setOther(true);
		f.name = 'Club';
		expect(f.canSubmit).toBe(false);
		f.host = 'bad.example.org';
		await f.check();
		expect(f.blocked).toBe(true);
		f.host = 'ok.example.org';
		expect(f.verdict).toBeNull();
		await f.check();
		expect(f.blocked).toBe(false);
		expect(f.verdict?.allowed).toBe(true);
		expect(f.canSubmit).toBe(true);
		f.host = 'other.example.org';
		expect(f.verdict).toBeNull();
	});

	it('turns a failed check into a refusal', async () => {
		const f = new CreateCommunityForm(async () => {
			throw new Error('no route');
		}, async () => {});
		f.setOther(true);
		f.host = 'x.example.org';
		await f.check();
		expect(f.verdict).toEqual({ allowed: false, note: 'no route', host: 'x.example.org' });
	});

	it('creates once and shows a refusal', async () => {
		const made: [string, string | null][] = [];
		let fail = true;
		const f = new CreateCommunityForm(async () => check('h'), async (name, host) => {
			if (fail) throw new Error('Not allowed.');
			made.push([name, host]);
		});
		f.name = ' Club ';
		await f.submit();
		expect(f.error).toBe('Not allowed.');
		expect(f.busy).toBe(false);
		fail = false;
		await f.submit();
		expect(made).toEqual([['Club', null]]);
		expect(f.error).toBeNull();
	});
});
