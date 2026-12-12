// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Settings, Bots (desktop `automation.rs`): making bots, their keys, deleting. A key is shown once,
 * right after it is made, and is dropped from the state as soon as the person hides it. Making and
 * deleting are sensitive actions: the backend asks for the step-up. Widget: `BotsSection.svelte`.
 */

import type { Backend } from '../backend/backend';
import type { BotInfo } from '../backend/types';
import { validUsername } from '../backend/wasm-admin';

export const BOTS_INTRO =
	'A bot is an account that a program signs in to with a key. It can join communities with an invite and send messages, like any member. Whoever holds its key can act as the bot, so keep keys secret.';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A secret shown once. */
export interface ShownSecret {
	/** What it is, for example "Key of Robot". */
	title: string;
	secret: string;
}

export interface BotsUi {
	bots: BotInfo[] | null;
	username: string;
	name: string;
	shown: ShownSecret | null;
	/** A destructive button that was clicked once. */
	armed: string | null;
	busy: boolean;
	notice: string | null;
}

export const initialBots = (): BotsUi => ({ bots: null, username: '', name: '', shown: null, armed: null, busy: false, notice: null });

export class BotsFlow {
	constructor(
		private backend: Backend,
		public ui: BotsUi
	) {}

	async load(): Promise<void> {
		try {
			this.ui.bots = await this.backend.bots();
		} catch (e) {
			this.ui.notice = `Could not load your bots: ${message(e)}`;
		}
	}

	async create(): Promise<void> {
		const username = this.ui.username.trim().toLowerCase();
		if (!validUsername(username)) {
			this.ui.notice = 'Pick a username with letters, digits and . _ % + - only.';
			return;
		}
		await this.run(async () => {
			const made = await this.backend.createBot(username, this.ui.name.trim());
			Object.assign(this.ui, { username: '', name: '', shown: { title: `Key of ${made.bot.name}`, secret: made.secret } });
		});
	}

	hide(): void {
		this.ui.shown = null;
	}

	/** A destructive button's first click. */
	arm(key: string): void {
		this.ui.armed = key;
	}

	async deleteBot(id: string): Promise<void> {
		this.ui.armed = null;
		await this.run(() => this.backend.deleteBot(id));
	}

	async addKey(id: string): Promise<void> {
		const bot = this.ui.bots?.find((b) => b.id === id);
		const label = `Key ${(bot?.keys.length ?? 0) + 1}`;
		await this.run(async () => {
			const made = await this.backend.addBotKey(id, label);
			this.ui.shown = { title: `New key of ${bot?.name ?? ''}`, secret: made.secret };
		});
	}

	async deleteKey(id: string, key: string): Promise<void> {
		this.ui.armed = null;
		await this.run(() => this.backend.deleteBotKey(id, key));
	}

	/** One change, then the list again. */
	private async run(change: () => Promise<unknown>): Promise<void> {
		this.ui.busy = true;
		this.ui.notice = null;
		try {
			await change();
			this.ui.bots = await this.backend.bots();
		} catch (e) {
			this.ui.notice = message(e);
		}
		this.ui.busy = false;
	}
}
