// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { beforeEach, describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { otherServer, reportAbout, reportPlace, reportTitle } from './operator';
import { AdminCommunities, AdminReports } from './operator.svelte';

describe('the server of somebody', () => {
	it('is named when it is another one', () => {
		expect(otherServer('cy@chat.example.net', 'mira@harmony.example')).toBe('chat.example.net');
		expect(otherServer('cy@B.test:8443', 'mira@harmony.example')).toBe('b.test');
		expect(otherServer('ada@harmony.example', 'mira@Harmony.example')).toBeNull();
		expect(otherServer('u-ada', 'mira@harmony.example')).toBeNull();
		expect(otherServer('cy@chat.example.net', undefined)).toBeNull();
	});
});

describe('how a report is listed', () => {
	const base = { id: 'r', created: 0, reporter: 'a@x.test', status: 'open' as const };
	it('names the reason, who it is about and where', () => {
		const m = { ...base, kind: 'message' as const, reason: 'self_harm', author: 'b@y.test', domain: 'y.test', community: { id: 'c', name: 'Club' } };
		expect([reportTitle(m), reportAbout(m), reportPlace(m)]).toEqual(['Self harm', 'b@y.test', 'Club']);
		expect(reportPlace({ ...m, community: { id: 'c', name: 'Club', deleted: true } })).toBe('Club (deleted)');
		expect(reportPlace({ ...m, community: { id: 'c', name: '', deleted: true } })).toBe('A community (deleted)');
		const q = { ...base, kind: 'request' as const, author: 'b@y.test', domain: 'y.test' };
		expect([reportTitle(q), reportPlace(q)]).toEqual(['Message request', 'Direct message']);
		const s = { ...base, kind: 'server' as const, reason: 'spam', domain: 'y.test' };
		expect([reportTitle(s), reportAbout(s), reportPlace(s)]).toEqual(['Spam', 'y.test', 'The whole server']);
	});
});

describe('the report inbox', () => {
	let tab: AdminReports;
	beforeEach(async () => {
		tab = new AdminReports(new MockBackend());
		await tab.load();
	});

	it('lists the open ones, a few of each kind, and counts them', () => {
		expect(new Set(tab.reports!.map((r) => r.kind))).toEqual(new Set(['message', 'request', 'server']));
		expect(tab.open).toBe(tab.reports!.length);
	});

	it('opens one, which is sealed for a request', async () => {
		await tab.show(tab.reports!.find((r) => r.kind === 'request')!);
		expect(tab.selected).toMatchObject({ sealed: true, messages: [] });
	});

	it('closes one and opens it again', async () => {
		const before = tab.open;
		await tab.show(tab.reports![0]);
		await tab.setStatus('resolved');
		expect(tab.selected!.status).toBe('resolved');
		expect(tab.open).toBe(before - 1);
		await tab.list('closed');
		expect(tab.selected).toBeNull();
		await tab.show(tab.reports!.find((r) => r.status === 'resolved')!);
		await tab.setStatus('open');
		expect(tab.open).toBe(before);
	});
});

describe('the communities', () => {
	let backend: MockBackend;
	let tab: AdminCommunities;
	beforeEach(async () => {
		backend = new MockBackend();
		tab = new AdminCommunities(backend);
		await tab.load();
	});

	it('closes and opens one', async () => {
		const c = tab.communities!.find((c) => !c.closed)!;
		tab.show(c);
		tab.askClose(c);
		tab.closing!.note = 'scam';
		expect(await tab.close()).toBe(true);
		expect(tab.closing).toBeNull();
		expect(tab.selected!.closed).toMatchObject({ note: 'scam' });
		await tab.reopen();
		expect(tab.selected!.closed).toBeUndefined();
	});

	it('cannot open one that nobody is left in', async () => {
		await expect(backend.adminOpenCommunity(tab.communities!.find((c) => !c.owner)!.id)).rejects.toThrow();
	});

	it('deletes a closed one only with its name typed', async () => {
		const c = tab.communities!.find((c) => c.closed)!;
		tab.show(c);
		tab.askDelete();
		tab.deleting!.typed = 'something else';
		await tab.delete();
		expect(tab.deleting).not.toBeNull();
		tab.deleting!.typed = c.name;
		await tab.delete();
		expect(tab.selected).toBeNull();
		expect(tab.communities!.some((x) => x.id === c.id)).toBe(false);
	});

	it('takes a report of a server into the inbox', async () => {
		const inbox = new AdminReports(backend);
		await inbox.load();
		const before = inbox.open;
		await backend.reportServer('new.example', 'spam', '');
		await inbox.load();
		expect(inbox.open).toBe(before + 1);
	});
});
