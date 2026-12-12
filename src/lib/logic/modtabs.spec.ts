// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The tests of the desktop's `moderation.rs` and `integrations.rs` (webhooks), ported.
import { describe, expect, it, vi } from 'vitest';
import type { ReportItem, WebhookInfo } from '../backend/types';
import { AuditTab, HooksTab, MAX_SLOWMODE, ReportsTab, RulesTab, SlowTab, checkNewHook, parseSlowmode, reasonLabel, upsertHook } from './modtabs.svelte';

const report = (id: string, status: string): ReportItem => ({
	id,
	community: 'g',
	channel: 'c',
	reporter: 'a',
	reason: 'spam',
	comment: '',
	status,
	evidence: 'hello',
	createdAt: 0
});

describe('slow mode input', () => {
	it('is checked', () => {
		expect(parseSlowmode('')).toEqual({ value: 0 });
		expect(parseSlowmode(' 30 ')).toEqual({ value: 30 });
		expect(parseSlowmode('21600')).toEqual({ value: MAX_SLOWMODE });
		expect(parseSlowmode('21601')).toHaveProperty('error');
		expect(parseSlowmode('abc')).toHaveProperty('error');
		expect(parseSlowmode('-1')).toHaveProperty('error');
		expect(parseSlowmode('1.5')).toHaveProperty('error');
	});

	it('is sent and reported', async () => {
		const set = vi.fn().mockResolvedValue(undefined);
		const tab = new SlowTab({ setSlowmode: set, changed: async () => {} });
		tab.typed.c = '30';
		await tab.set('c', 0);
		expect(set).toHaveBeenCalledWith('c', 30);
		expect(tab.notice).toBe('Slow mode is 30 seconds.');
		tab.typed.c = 'abc';
		await tab.set('c', 0);
		expect(set).toHaveBeenCalledTimes(1);
		expect(tab.notice).toBe('Type a number of seconds.');
		tab.typed.c = '0';
		await tab.set('c', 5);
		expect(tab.notice).toBe('Slow mode is off.');
	});
});

describe('reports', () => {
	const api = () => ({
		list: vi.fn().mockResolvedValue([]),
		act: vi.fn().mockResolvedValue(undefined)
	});

	it('select the first open one and filter the closed ones', () => {
		const tab = new ReportsTab(api());
		tab.loaded([report('r1', 'resolved'), report('r2', 'open')]);
		expect(tab.selected).toBe('r2');
		expect(tab.visible().map((r) => r.id)).toEqual(['r2']);
		tab.onlyOpen = false;
		expect(tab.visible()).toHaveLength(2);
	});

	it('are busy until the answer, then the list is loaded again', async () => {
		const a = api();
		let done: () => void = () => {};
		a.act.mockReturnValue(new Promise<void>((r) => (done = r)));
		const tab = new ReportsTab(a);
		tab.loaded([report('r2', 'open')]);
		const p = tab.act('dismiss');
		expect(tab.busy).toBe(true);
		void tab.act('resolve');
		expect(a.act).toHaveBeenCalledTimes(1);
		done();
		await p;
		expect(tab.busy).toBe(false);
		expect(a.act).toHaveBeenCalledWith(expect.objectContaining({ id: 'r2' }), 'dismiss');
		expect(a.list).toHaveBeenCalled();
		expect(tab.notice).toBe('Done. The audit log has it.');
	});

	it('are not acted on once closed', async () => {
		const a = api();
		const tab = new ReportsTab(a);
		tab.loaded([report('r1', 'resolved')]);
		tab.selected = 'r1';
		await tab.act('dismiss');
		expect(a.act).not.toHaveBeenCalled();
	});

	it('name their reason', () => {
		expect(reasonLabel('self_harm')).toBe('Self harm');
		expect(reasonLabel('odd')).toBe('odd');
	});
});

describe('the audit log', () => {
	it('appends older pages', async () => {
		const item = (id: string) => ({
			id,
			actor: 'a',
			action: 'x',
			detail: '',
			at: 0
		});
		const more = vi.fn().mockResolvedValue({ items: [item('3')] });
		const tab = new AuditTab({ page: more });
		tab.loaded({ items: [item('1'), item('2')], next: 'n1' }, false);
		await tab.more();
		expect(more).toHaveBeenCalledWith('n1');
		expect(tab.page?.items.map((i) => i.id)).toEqual(['1', '2', '3']);
		expect(tab.page?.next).toBeUndefined();
		await tab.more();
		expect(more).toHaveBeenCalledTimes(1);
	});
});

describe('content rules', () => {
	const make = () => new RulesTab({ save: vi.fn().mockResolvedValue(undefined) }, []);

	it('need a name, patterns and an action', () => {
		const tab = make();
		tab.add();
		expect(tab.rules).toHaveLength(0);
		expect(tab.notice).toBe('Give the rule a name and at least one pattern.');
		tab.newName = 'No ads';
		tab.newPatterns = 'buy now\n\n  cheap*  ';
		tab.block = tab.flag = false;
		tab.add();
		expect(tab.notice).toBe('Choose what the rule does: block, flag or both.');
		tab.block = true;
		tab.flag = true;
		tab.add();
		expect(tab.rules).toHaveLength(1);
		expect(tab.rules[0]).toMatchObject({
			name: 'No ads',
			patterns: ['buy now', 'cheap*'],
			block: true,
			flag: true,
			regex: false
		});
		expect(tab.newName).toBe('');
		tab.remove(0);
		expect(tab.rules).toHaveLength(0);
	});

	it('are saved', async () => {
		const save = vi.fn().mockResolvedValue(undefined);
		const tab = new RulesTab({ save }, []);
		tab.newName = 'A';
		tab.newPatterns = 'x';
		tab.add();
		await tab.save();
		expect(save).toHaveBeenCalledWith([expect.objectContaining({ name: 'A' })]);
		expect(tab.notice).toBe("Rules saved. Members' apps pick them up now.");
	});
});

describe('webhooks', () => {
	const hook = (id: string, name: string): WebhookInfo => ({
		id,
		community: 'g',
		channel: 'c1',
		name
	});

	it('need a name and an https picture', () => {
		expect(checkNewHook(' CI ', '')).toEqual({ name: 'CI' });
		expect(checkNewHook('CI', ' https://ci.example/a.png ')).toEqual({
			name: 'CI',
			avatar: 'https://ci.example/a.png'
		});
		expect(checkNewHook('  ', '')).toHaveProperty('error');
		expect(checkNewHook('x'.repeat(81), '')).toHaveProperty('error');
		expect(checkNewHook('CI', 'http://ci.example/a.png')).toHaveProperty('error');
		expect(checkNewHook('CI', 'https://' + 'a'.repeat(510))).toHaveProperty('error');
	});

	it('follow the events', () => {
		let list = upsertHook([], hook('w1', 'CI'));
		list = upsertHook(list, hook('w2', 'Deploy'));
		list = upsertHook(list, hook('w1', 'Builds'));
		expect(list.map((h) => h.name)).toEqual(['Builds', 'Deploy']);
	});

	const api = () => ({
		list: vi.fn().mockResolvedValue([]),
		create: vi.fn().mockResolvedValue({
			webhook: hook('w1', 'CI'),
			url: 'https://h/hook/1'
		}),
		rename: vi.fn().mockResolvedValue(hook('w1', 'Builds')),
		remove: vi.fn().mockResolvedValue(undefined)
	});

	it('are created in the chosen channel, the link shown once', async () => {
		const a = api();
		const tab = new HooksTab(a, ['c1', 'c2']);
		await tab.create();
		expect(tab.notice).toBe('Give it a name of 1 to 80 characters.');
		tab.name = 'CI';
		tab.channel = 'c2';
		await tab.create();
		expect(a.create).toHaveBeenCalledWith('c2', 'CI', undefined);
		expect(tab.created?.url).toBe('https://h/hook/1');
		expect(tab.hooks.map((h) => h.id)).toEqual(['w1']);
		expect(tab.name).toBe('');
		tab.hide();
		expect(tab.created).toBeNull();
	});

	it('are renamed and deleted after the question', async () => {
		const a = api();
		const tab = new HooksTab(a, ['c1']);
		tab.loaded([hook('w1', 'CI')]);
		tab.startRename(tab.hooks[0]);
		tab.renaming!.name = 'Builds';
		await tab.saveRename();
		expect(a.rename).toHaveBeenCalledWith('w1', 'Builds');
		expect(tab.hooks[0].name).toBe('Builds');
		expect(tab.renaming).toBeNull();
		tab.askDelete('w1');
		expect(tab.confirmDelete).toBe('w1');
		await tab.remove('w1');
		expect(a.remove).toHaveBeenCalledWith('w1');
		expect(tab.hooks).toHaveLength(0);
	});
});
