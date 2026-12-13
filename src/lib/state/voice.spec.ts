// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { VoiceUi } from './voice.svelte';
import type { JoinOptions, MediaStatus, RoomState, VoiceEngine, VoiceTile } from '../voice/types';

class FakeEngine implements VoiceEngine {
	calls: string[] = [];
	rooms: Record<string, RoomState[]> = {};
	talking: string[] = [];
	me: RoomState | null = null;
	media: MediaStatus = { state: 'new', keysReady: false };
	failJoin: string | null = null;
	private listeners = new Set<() => void>();
	async available(channel: string) {
		this.calls.push(`available ${channel}`);
		return channel !== 'nope';
	}
	async join(channel: string, opts: JoinOptions) {
		this.calls.push(`join ${channel} mute=${opts.selfMute} deaf=${opts.selfDeaf}`);
		if (this.failJoin) throw new Error(this.failJoin);
		this.me = this.state('me@x', channel, { self_mute: opts.selfMute, self_deaf: opts.selfDeaf });
		this.rooms[channel] = [this.me];
		this.fire();
	}
	async leave() {
		this.calls.push('leave');
		this.me = null;
		this.fire();
	}
	async setSelf(channel: string, mute: boolean, deaf: boolean) {
		this.calls.push(`self ${channel} ${mute} ${deaf}`);
		if (this.me) this.me = { ...this.me, self_mute: mute, self_deaf: deaf };
		this.fire();
	}
	async setCamera(on: boolean) {
		this.calls.push(`camera ${on}`);
	}
	async setScreen(on: boolean) {
		this.calls.push(`screen ${on}`);
	}
	room(channel: string) {
		return this.rooms[channel] ?? [];
	}
	busyRooms() {
		return Object.keys(this.rooms).filter((c) => this.rooms[c].length > 0);
	}
	speaking() {
		return this.talking;
	}
	own() {
		return this.me;
	}
	status() {
		return this.media;
	}
	tiles(): VoiceTile[] {
		return [];
	}
	onChange(l: () => void) {
		this.listeners.add(l);
		return () => this.listeners.delete(l);
	}
	fire() {
		for (const l of this.listeners) l();
	}
	state(fid: string, channel: string, over: Partial<RoomState> = {}): RoomState {
		return { channel_id: channel, connection_id: 'c-' + fid, fid, self_mute: false, self_deaf: false, server_mute: false, server_deaf: false, camera: false, screen: false, screen_audio: false, joined_at: 1, ...over };
	}
}

const start = () => {
	const engine = new FakeEngine();
	const ui = new VoiceUi(() => engine, (fid) => fid.split('@')[0]);
	return { engine, ui };
};

describe('VoiceUi', () => {
	it('has no voice without an engine', async () => {
		const ui = new VoiceUi(() => undefined, (f) => f);
		expect(ui.supported).toBe(false);
		await ui.join('c1');
		expect(ui.current).toBeNull();
	});

	it('joins a channel and shows the call panel as connecting, then connected', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		expect(engine.calls).toContain('join c1 mute=false deaf=false');
		expect(ui.current).toMatchObject({ channel: 'c1', phase: 'connecting', muted: false, deafened: false });
		engine.media = { state: 'connected', keysReady: true };
		engine.fire();
		expect(ui.current?.phase).toBe('connected');
		expect(ui.current?.text).toBe('Voice connected');
	});

	it('lists the participants of a channel with the speaking ring, also for rooms not joined', async () => {
		const { engine, ui } = start();
		engine.rooms['c2'] = [engine.state('amy@x', 'c2'), engine.state('bob@x', 'c2', { self_mute: true })];
		engine.talking = ['c-amy@x'];
		engine.fire();
		const m = ui.membersIn('c2');
		expect(m.map((x) => [x.name, x.speaking, x.muted])).toEqual([
			['amy', true, false],
			['bob', false, true]
		]);
		expect(ui.busy('c2')).toBe(true);
		expect(ui.busy('c3')).toBe(false);
	});

	it('toggles mute and deafen; deafening mutes and undeafening restores the earlier mute', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		await ui.toggleMute();
		expect(ui.current?.muted).toBe(true);
		await ui.toggleMute();
		expect(ui.current?.muted).toBe(false);
		await ui.toggleDeafen();
		expect(engine.calls.at(-1)).toBe('self c1 true true');
		expect(ui.current).toMatchObject({ muted: true, deafened: true });
		await ui.toggleDeafen();
		expect(engine.calls.at(-1)).toBe('self c1 false false');
		// Muted before deafening: still muted after.
		await ui.toggleMute();
		await ui.toggleDeafen();
		await ui.toggleDeafen();
		expect(engine.calls.at(-1)).toBe('self c1 true false');
	});

	it('leaves the old call before joining another channel', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		await ui.join('c2');
		expect(engine.calls.filter((c) => c.startsWith('join') || c === 'leave')).toEqual(['join c1 mute=false deaf=false', 'leave', 'join c2 mute=false deaf=false']);
		expect(ui.current?.channel).toBe('c2');
	});

	it('leaving clears the call', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		await ui.leave();
		expect(ui.current).toBeNull();
		expect(engine.calls.at(-1)).toBe('leave');
	});

	it('shows the error when joining fails and stays out of the call', async () => {
		const { engine, ui } = start();
		engine.failJoin = 'Microphone access was refused.';
		await ui.join('c1');
		expect(ui.current).toBeNull();
		expect(ui.error).toBe('Microphone access was refused.');
		engine.failJoin = null;
		await ui.join('c1');
		expect(ui.error).toBeNull();
	});

	it('drops the call when the host ended it (disconnected or moved out)', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		engine.me = null;
		engine.fire();
		expect(ui.current).toBeNull();
	});

	it('knows which channels can be joined: only where the host lists voice', async () => {
		const { ui } = start();
		expect(await ui.canJoin('c1')).toBe(true);
		expect(await ui.canJoin('nope')).toBe(false);
	});

	it('follows the server mute of the own state', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		engine.me = { ...engine.me!, server_mute: true };
		engine.fire();
		expect(ui.current?.serverMuted).toBe(true);
	});
});
