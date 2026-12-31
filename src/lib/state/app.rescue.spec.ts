// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { drafts } from '../logic/drafts';
import { AppState } from './app.svelte';

let kept: Map<string, string>;
beforeEach(() => {
	kept = new Map();
	vi.stubGlobal('sessionStorage', {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
		removeItem: (k: string) => void kept.delete(k)
	});
	vi.stubGlobal('location', { pathname: '/' });
	vi.stubGlobal('document', { querySelectorAll: () => [], querySelector: () => null });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
	drafts.clear();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

async function started() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const reload = vi.fn();
	backend.reload = reload;
	const app = new AppState(backend);
	await app.init();
	app.handleEvent({ type: 'connection', connected: true, resumed: false, home: true });
	const community = app.communities[0].id;
	const channel = app.structure[community].channels[0].id;
	return { app, backend, reload, channel };
}

describe('a client that has stopped', () => {
	it('is loaded again; drafts and messages on their way are kept for the account', async () => {
		const t = await started();
		t.backend.sendMessage = () => new Promise(() => {});
		void t.app.send(t.channel, 'on its way');
		await new Promise((r) => setTimeout(r, 20));
		const nonce = t.app.conversation(t.channel).messages.at(-1)!.nonce!;
		drafts.set(t.channel, { text: 'half', files: [] });
		expect(t.backend.simulateStuck({ why: 'send' })).toBe(true);
		expect(t.reload).toHaveBeenCalledOnce();

		// The page after the reload.
		drafts.clear();
		const next = await started();
		expect(drafts.get(t.channel)?.text).toBe('half');
		const back = next.app.conversation(t.channel).messages.filter((m) => m.nonce === nonce);
		expect(back).toMatchObject([{ content: 'on its way', delivery: 'failed' }]);

		// It had arrived: the listing takes its place.
		const list = next.backend.getMessages.bind(next.backend);
		next.backend.getMessages = async (id, q) => {
			const page = await list(id, q);
			return { ...page, messages: [...page.messages, { ...back[0], id: 'zz1', delivery: 'sent', nonce }] };
		};
		next.app.conversation(t.channel).loaded = false;
		await next.app.open(t.channel);
		expect(next.app.conversation(t.channel).messages.filter((m) => m.nonce === nonce)).toMatchObject([{ id: 'zz1' }]);
	});

	it('is left alone where that would lose something, and says so', async () => {
		const t = await started();
		const refused = () => {
			expect(t.backend.simulateStuck({ why: 'crash' })).toBe(false);
			expect(t.app.stopped).toBe(true);
		};
		drafts.set(t.channel, { text: '', files: [new File([], 'a')] });
		refused();
		drafts.clear();
		t.app.voice.current = { channel: 'v' } as never;
		refused();
		t.app.voice.current = null;
		// A recovery code that is shown once.
		t.app.devices.newWayUi.open = true;
		t.app.devices.newWayUi.code = 'ABCD';
		refused();
		t.app.devices.newWayUi.open = false;
		t.app.approvalUi.busy = true;
		refused();
		t.app.approvalUi.busy = false;
		vi.stubGlobal('location', { pathname: '/settings' });
		refused();
		expect(t.reload).not.toHaveBeenCalled();
		vi.stubGlobal('location', { pathname: '/' });
		expect(t.backend.simulateStuck({ why: 'crash' })).toBe(true);
	});

	it('is not loaded again for ever, but the user can', async () => {
		const t = await started();
		for (let i = 0; i < 3; i++) expect(t.backend.simulateStuck({ why: 'crash' })).toBe(true);
		expect(t.backend.simulateStuck({ why: 'crash' })).toBe(false);
		expect(t.app.stopped).toBe(true);
		drafts.set(t.channel, { text: 'half', files: [] });
		t.app.reloadStopped();
		expect(t.reload).toHaveBeenCalledTimes(4);
		expect(kept.get('harmony.rescue.kept')).toContain('half');
	});

	it('leaves nothing behind at a sign-out', async () => {
		const t = await started();
		drafts.set(t.channel, { text: 'half', files: [] });
		t.backend.simulateStuck({ why: 'crash' });
		await t.app.logout();
		expect(kept.has('harmony.rescue.kept')).toBe(false);
		expect(drafts.size).toBe(0);
	});

	it('is not taken for stopped while there is no connection, unless it crashed', async () => {
		const t = await started();
		t.app.handleEvent({ type: 'connection', connected: false, resumed: false, home: true });
		expect(t.backend.simulateStuck({ why: 'back' })).toBe(false);
		expect(t.app.stopped).toBe(false);
		expect(t.backend.simulateStuck({ why: 'crash' })).toBe(true);
	});
});
