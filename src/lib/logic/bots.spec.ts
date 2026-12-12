// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `automation.rs` bot tests, for the web.
import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import type { BotInfo } from '../backend/types';
import { BotsFlow, initialBots } from './bots';

const bot = (keys = 1): BotInfo => ({
	id: 'b1',
	username: 'robot',
	fid: 'robot@x',
	name: 'Robot',
	keys: Array.from({ length: keys }, (_, i) => ({ id: `k${i}`, name: `Key ${i + 1}`, hint: 'ab' }))
});

function setup(calls: Partial<Record<keyof Backend, (...a: never[]) => Promise<unknown>>> = {}) {
	const backend = { bots: async () => [bot()], ...calls } as unknown as Backend;
	const flow = new BotsFlow(backend, initialBots());
	return { flow, ui: flow.ui };
}

describe('bots', () => {
	it('a bad username is refused before asking the server', async () => {
		let asked = 0;
		const { flow, ui } = setup({ createBot: async () => void asked++ });
		ui.username = 'two words';
		await flow.create();
		expect(asked).toBe(0);
		expect(ui.busy).toBe(false);
		expect(ui.notice).toContain('username');
	});

	it('a new key is shown once and forgotten when hidden', async () => {
		let got: unknown[] = [];
		const { flow, ui } = setup({
			createBot: async (...a: never[]) => ((got = a), { bot: bot(), secret: 'bsat_secret' })
		});
		ui.username = ' Robot ';
		ui.name = ' Robot ';
		await flow.create();
		expect(got).toEqual(['robot', 'Robot']);
		expect(ui.busy).toBe(false);
		expect(ui.shown?.secret).toBe('bsat_secret');
		expect(ui.shown?.title).toBe('Key of Robot');
		expect([ui.username, ui.name]).toEqual(['', '']);
		expect(ui.bots).toHaveLength(1);
		flow.hide();
		expect(ui.shown).toBeNull();
		expect(JSON.stringify(ui)).not.toContain('bsat_secret');
	});

	it('deleting a bot asks twice', async () => {
		let deleted: unknown[] = [];
		const { flow, ui } = setup({ deleteBot: async (...a: never[]) => void (deleted = a) });
		flow.arm('bot:b1');
		expect(ui.armed).toBe('bot:b1');
		expect(deleted).toEqual([]);
		await flow.deleteBot('b1');
		expect(deleted).toEqual(['b1']);
		expect(ui.armed).toBeNull();
	});

	it('a refused change shows the reason', async () => {
		const { flow, ui } = setup({ deleteBot: async () => Promise.reject(new Error('no')) });
		await flow.deleteBot('b1');
		expect(ui.notice).toBe('no');
		expect(ui.busy).toBe(false);
	});

	it('a new key is named after the number of keys', async () => {
		let name = '';
		const { flow, ui } = setup({ addBotKey: async (_id: never, n: never) => ((name = n), { key: bot().keys[0], secret: 's' }) });
		await flow.load();
		await flow.addKey('b1');
		expect(name).toBe('Key 2');
		expect(ui.shown?.title).toBe('New key of Robot');
	});
});
