// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The page's voice state (harmony-voice §2): the rooms shown in the channel list, the call this
 * device is in and its panel (mute, deafen, camera, screen, leave). The media itself is the
 * `VoiceEngine`'s; the state here is read from it whenever it says something changed. */

import { arrangeTiles, callPhase, layerChoices, phaseText, roomMembers, type CallPhase, type RoomMember, type TileSize } from '../logic/voice';
import type { VoiceEngine, VoiceTile } from '../voice/types';

export interface Call {
	channel: string;
	phase: CallPhase;
	text: string;
	muted: boolean;
	deafened: boolean;
	serverMuted: boolean;
	camera: boolean;
	screen: boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class VoiceUi {
	/** The call this device is in, null when not in one. */
	current = $state<Call | null>(null);
	error = $state<string | null>(null);
	/** Bumped on every engine change: the rooms are read from the engine's cache. */
	private tick = $state(0);
	/** The pictures of the call (camera, screen). */
	tiles = $state<VoiceTile[]>([]);
	/** The tile the user focused (big tile, layer `f`). */
	focusId = $state<string | null>(null);
	/** What the grid reports of each tile: its width and whether it is on screen. */
	private sizes: Record<string, TileSize> = {};
	private lastChoices = '';
	private engine?: VoiceEngine;
	private off?: () => void;
	/** Whether a mute was on before deafening, to restore it. */
	private mutedBeforeDeaf = false;

	constructor(
		private engineOf: () => VoiceEngine | undefined,
		private nameOf: (fid: string) => string
	) {}

	/** The backend has voice (a browser build with the client library). */
	get supported(): boolean {
		return !!this.engineOf();
	}

	private get(): VoiceEngine | undefined {
		const e = this.engineOf();
		if (e && e !== this.engine) {
			this.off?.();
			this.engine = e;
			this.off = e.onChange(() => this.refresh());
		}
		return e;
	}

	async canJoin(channel: string): Promise<boolean> {
		return (await this.get()?.available(channel)) ?? false;
	}

	/** Reads the engine's cache again: the rooms, and the call (dropped if the host ended it). */
	refresh() {
		const e = this.engine;
		this.tick++;
		if (!e) return;
		const cur = this.current;
		if (!cur) return;
		const own = e.own();
		if (!own) {
			this.current = null;
			this.tiles = [];
			return;
		}
		this.tiles = e.tiles();
		for (const id of Object.keys(this.sizes)) if (!this.tiles.some((t) => t.id === id)) delete this.sizes[id];
		this.resubscribe();
		const phase = callPhase(e.status());
		this.current = {
			...cur,
			channel: own.channel_id,
			phase,
			text: phaseText(phase),
			muted: own.self_mute || own.server_mute,
			deafened: own.self_deaf || own.server_deaf,
			serverMuted: own.server_mute,
			camera: own.camera,
			screen: own.screen
		};
	}

	/** The big tile and the thumbnails. */
	get layout() {
		const cur = this.current;
		return arrangeTiles(this.tiles, cur && this.engine ? this.engine.active(cur.channel) : null, this.focusId);
	}

	/** Focus a tile (it gets the big place and the best layer), or let go of it. */
	focus(id: string) {
		this.focusId = this.focusId === id ? null : id;
		this.resubscribe();
	}

	/** The grid says how wide a tile is shown and whether it is on screen. */
	report(id: string, width: number, visible: boolean) {
		this.sizes[id] = { width, visible };
		this.resubscribe();
	}

	private resubscribe() {
		const e = this.engine;
		if (!e || !this.current) return;
		const choices = layerChoices(this.tiles, this.sizes, this.focusId);
		const key = choices.map((c) => `${c.mid}=${c.layer}`).join(',');
		if (key === this.lastChoices) return;
		this.lastChoices = key;
		if (choices.length > 0) e.subscribe(choices);
	}

	membersIn(channel: string): RoomMember[] {
		void this.tick;
		const e = this.get();
		return e ? roomMembers(e.room(channel), e.speaking(channel), this.nameOf) : [];
	}

	busy(channel: string): boolean {
		void this.tick;
		return (this.get()?.busyRooms() ?? []).includes(channel);
	}

	async join(channel: string) {
		const e = this.get();
		if (!e) return;
		if (this.current?.channel === channel) return;
		this.error = null;
		try {
			if (this.current) await this.leave();
			this.mutedBeforeDeaf = false;
			this.current = { channel, phase: 'connecting', text: phaseText('connecting'), muted: false, deafened: false, serverMuted: false, camera: false, screen: false };
			await e.join(channel, { selfMute: false, selfDeaf: false });
			this.refresh();
		} catch (err) {
			this.current = null;
			this.error = message(err);
		}
	}

	async leave() {
		const e = this.engine;
		this.current = null;
		this.tiles = [];
		this.sizes = {};
		this.lastChoices = '';
		this.focusId = null;
		await e?.leave().catch(() => {});
		this.tick++;
	}

	private async self(mute: boolean, deaf: boolean) {
		const cur = this.current;
		if (!cur || !this.engine) return;
		try {
			await this.engine.setSelf(cur.channel, mute, deaf);
			this.refresh();
		} catch (err) {
			this.error = message(err);
		}
	}

	async toggleMute() {
		const cur = this.current;
		if (!cur) return;
		// Muting is part of being deafened: unmuting while deafened ends the deafening.
		await this.self(!cur.muted, cur.deafened && cur.muted ? false : cur.deafened);
	}

	async toggleDeafen() {
		const cur = this.current;
		if (!cur) return;
		if (cur.deafened) {
			await this.self(this.mutedBeforeDeaf, false);
		} else {
			this.mutedBeforeDeaf = cur.muted;
			await this.self(true, true);
		}
	}

	async toggleCamera() {
		const cur = this.current;
		if (!cur || !this.engine) return;
		try {
			await this.engine.setCamera(!cur.camera);
			this.refresh();
		} catch (err) {
			this.error = message(err);
		}
	}

	async toggleScreen() {
		const cur = this.current;
		if (!cur || !this.engine) return;
		try {
			await this.engine.setScreen(!cur.screen);
			this.refresh();
		} catch (err) {
			this.error = message(err);
		}
	}
}
