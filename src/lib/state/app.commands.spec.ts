// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Bot `/command` invocation in `AppState.send` (desktop `app/composer.rs`, `integrations.rs`).
import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { AppState } from './app.svelte';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	const [c] = app.communities;
	const channel = app.structure[c.id].channels[0].id;
	await app.open(channel);
	const bot = app.roster[c.id].members.find((m) => m.userId !== app.meId)!.userId;
	app.commands[c.id] = [
		{ bot, name: 'roll', description: '', options: [{ name: 'sides', description: '', type: 'number', required: false }] }
	];
	return { app, backend, channel, bot };
}

describe('sending a bot command', () => {
	it('a known command is sent as a command invocation, not as text', async () => {
		const { app, backend, channel, bot } = await start();
		const before = app.conversation(channel).messages.length;
		await app.send(channel, '/roll sides:6');
		expect(backend.commandsSent).toEqual([{ conversationId: channel, command: { bot, name: 'roll', options: [['sides', 6]] } }]);
		expect(app.conversation(channel).messages.length).toBe(before);
	});

	it('an unknown command, or one with files, goes as ordinary text', async () => {
		const { app, backend, channel } = await start();
		await app.send(channel, '/nope');
		expect(backend.commandsSent).toEqual([]);
		expect(app.conversation(channel).messages.at(-1)?.content).toBe('/nope');
	});

	it('a command of a bot that is not a member here is ordinary text', async () => {
		const { app, backend, channel } = await start();
		app.commands[app.communityOf(channel)!] = [{ bot: 'ghost@x', name: 'roll', description: '', options: [] }];
		await app.send(channel, '/roll');
		expect(backend.commandsSent).toEqual([]);
	});

	it('a refused command shows the reason and sends nothing as text', async () => {
		const { app, backend, channel } = await start();
		backend.sendCommand = async () => {
			throw new Error('The bot is offline.');
		};
		const before = app.conversation(channel).messages.length;
		await app.send(channel, '/roll');
		expect(app.error).toBe('The bot is offline.');
		expect(app.conversation(channel).messages.length).toBe(before);
	});
});
