// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockBackend } from '../backend/mock';
import { takeTexts } from '../logic/rescue';
import { fieldSource } from '../logic/unsent';
import { AppState } from './app.svelte';

let kept: Map<string, string>;
beforeEach(() => {
	kept = new Map();
	vi.stubGlobal('sessionStorage', {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
		removeItem: (k: string) => void kept.delete(k)
	});
	vi.stubGlobal('document', { querySelectorAll: () => [] });
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
	fieldSource(() => ({ texts: {}, files: false }));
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
	it('is loaded again, and what was written and not sent is kept', async () => {
		const t = await started();
		t.backend.sendMessage = () => new Promise(() => {});
		void t.app.send(t.channel, 'on its way');
		await new Promise((r) => setTimeout(r, 20));
		fieldSource(() => ({ texts: { [t.channel]: 'half' }, files: false }));
		expect(t.backend.simulateStuck({ why: 'send' })).toBe(true);
		expect(t.reload).toHaveBeenCalledOnce();
		expect(takeTexts(sessionStorage)).toEqual({ [t.channel]: 'on its way\nhalf' });
		// Not again right away.
		expect(t.backend.simulateStuck({ why: 'crash' })).toBe(false);
		expect(t.reload).toHaveBeenCalledOnce();
	});

	it('is left alone during a call, with files chosen, and says so', async () => {
		const t = await started();
		fieldSource(() => ({ texts: {}, files: true }));
		expect(t.backend.simulateStuck({ why: 'crash' })).toBe(false);
		expect(t.app.error).toMatch(/has stopped/);
		fieldSource(() => ({ texts: {}, files: false }));
		t.app.voice.current = { channel: 'v' } as never;
		expect(t.backend.simulateStuck({ why: 'crash' })).toBe(false);
		expect(t.reload).not.toHaveBeenCalled();
	});

	it('is not taken for stopped while there is no connection, unless it crashed', async () => {
		const t = await started();
		t.app.handleEvent({ type: 'connection', connected: false, resumed: false, home: true });
		expect(t.backend.simulateStuck({ why: 'back' })).toBe(false);
		expect(t.app.error).toBeNull();
		expect(t.backend.simulateStuck({ why: 'crash' })).toBe(true);
	});
});
