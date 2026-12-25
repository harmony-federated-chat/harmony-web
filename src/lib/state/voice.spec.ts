// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceUi } from './voice.svelte';
import type { CallEvent, CallInfo, EngineCall, JoinOptions, MediaStatus, RoomState, VoiceEngine, VoiceTile } from '../voice/types';

class FakeEngine implements VoiceEngine {
	calls: string[] = [];
	rooms: Record<string, RoomState[]> = {};
	talking: string[] = [];
	me: RoomState | null = null;
	media: MediaStatus = { state: 'new', keysReady: false };
	failJoin: string | null = null;
	failSelf: string | null = null;
	/** Holds a join until `release` is called. */
	holdJoin: Promise<void> | null = null;
	/** The call, as the client library keeps it: it outlives `me` while it joins again. */
	callState: EngineCall | null = null;
	unsupported: () => string | null = () => null;
	private listeners = new Set<() => void>();
	async available(channel: string) {
		this.calls.push(`available ${channel}`);
		return channel !== 'nope';
	}
	async join(channel: string, opts: JoinOptions) {
		this.calls.push(`join ${channel} mute=${opts.selfMute} deaf=${opts.selfDeaf}${opts.ring ? ' ring' : ''}`);
		if (this.holdJoin) await this.holdJoin;
		if (this.failJoin) throw new Error(this.failJoin);
		this.callState = { channel, reconnecting: false, selfMute: opts.selfMute, selfDeaf: opts.selfDeaf };
		this.me = this.state('me@x', channel, { self_mute: opts.selfMute, self_deaf: opts.selfDeaf });
		this.rooms[channel] = [this.me];
		this.fire();
	}
	async leave() {
		this.calls.push('leave');
		this.me = null;
		this.callState = null;
		this.fire();
	}
	async setSelf(channel: string, mute: boolean, deaf: boolean) {
		this.calls.push(`self ${channel} ${mute} ${deaf}`);
		if (this.callState) this.callState = { ...this.callState, selfMute: this.callState.selfMute || mute, selfDeaf: this.callState.selfDeaf || deaf };
		if (this.failSelf) {
			this.fire();
			throw new Error(this.failSelf);
		}
		if (this.callState) this.callState = { ...this.callState, selfMute: mute, selfDeaf: deaf };
		if (this.me) this.me = { ...this.me, self_mute: mute, self_deaf: deaf };
		this.fire();
	}
	async setCamera(on: boolean) {
		this.calls.push(`camera ${on}`);
		if (this.me) this.me = { ...this.me, camera: on };
		this.fire();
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
	call() {
		return this.callState;
	}
	status() {
		return this.media;
	}
	async moderate(channel: string, fid: string, patch: { server_mute?: boolean; server_deaf?: boolean }) {
		this.calls.push(`moderate ${channel} ${fid} ${JSON.stringify(patch)}`);
	}
	async move(channel: string, fid: string, to: string) {
		this.calls.push(`move ${channel} ${fid} ${to}`);
	}
	async disconnect(channel: string, fid: string) {
		this.calls.push(`disconnect ${channel} ${fid}`);
	}
	async devices() {
		return { mics: [{ id: 'm1', label: 'Mic 1' }], cameras: [], speakers: [], mic: 'm1', camera: '', speaker: '' };
	}
	async setDevice(kind: string, id: string) {
		this.calls.push(`device ${kind} ${id}`);
	}
	ownTalking = false;
	bad: string[] = [];
	localSpeaking() {
		return this.ownTalking;
	}
	unverified() {
		return this.bad;
	}
	videos: VoiceTile[] = [];
	activeConn: string | null = null;
	tiles(): VoiceTile[] {
		return this.videos;
	}
	active() {
		return this.activeConn;
	}
	subscribe(choices: { mid: string; layer: string }[]) {
		this.calls.push('subscribe ' + choices.map((c) => `${c.mid}=${c.layer}`).join(','));
	}
	live: CallInfo[] = [];
	ended: CallInfo[] = [];
	private callListeners = new Set<(e: CallEvent) => void>();
	dmCalls() {
		return this.live;
	}
	onCall(l: (e: CallEvent) => void) {
		this.callListeners.add(l);
		return () => this.callListeners.delete(l);
	}
	say(e: CallEvent) {
		for (const l of this.callListeners) l(e);
	}
	async decline(channel: string) {
		this.calls.push(`decline ${channel}`);
	}
	async records(channel: string) {
		this.calls.push(`records ${channel}`);
		return { items: this.ended, next: null };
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

const start = (blocked: () => readonly string[] = () => []) => {
	const engine = new FakeEngine();
	const ui = new VoiceUi(() => engine, (fid) => fid.split('@')[0], () => 'bob@x', blocked);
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

	// Conformance C-8: a device that is not in the roster yet has no epoch secret; the client says
	// "Connecting..." (not "Voice connected") until it has the key, even when the transport is up.
	it('stays on connecting while the transport is up but the epoch secret has not arrived (C-8)', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		engine.media = { state: 'connected', keysReady: false };
		engine.fire();
		expect(ui.current?.phase).toBe('connecting');
		expect(ui.current?.text).toBe('Connecting...');
		engine.media = { state: 'connected', keysReady: true };
		engine.fire();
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

	it('shows the own speaking ring from the local microphone level and the unverified mark', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		engine.ownTalking = true;
		engine.bad = ['c-me@x'];
		engine.fire();
		const [me] = ui.membersIn('c1');
		expect([me.speaking, me.unverified]).toEqual([true, true]);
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

	it('drops the call when the client library gave up on it', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		engine.me = null;
		engine.callState = null;
		engine.fire();
		expect(ui.current).toBeNull();
	});

	it('keeps the call through remove, rejoin and own again; Leave and mute work in between (V1t1a)', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		await ui.toggleMute();
		expect(ui.current?.muted).toBe(true);
		// The host ended the connection (a move): the cache has no own state, core joins again.
		engine.me = null;
		engine.callState = { ...engine.callState!, channel: 'c2', reconnecting: true };
		engine.fire();
		expect(ui.current?.channel).toBe('c2');
		expect(ui.current?.phase).toBe('reconnecting');
		expect(ui.current?.muted).toBe(true);
		// Mute and deafen answer while there is no connection.
		await ui.toggleDeafen();
		expect(ui.current).not.toBeNull();
		expect(ui.current?.deafened).toBe(true);
		// The new connection: still the same call, still muted.
		engine.me = engine.state('me@x', 'c2', { self_mute: true, self_deaf: true });
		engine.callState = { ...engine.callState!, reconnecting: false };
		engine.fire();
		expect(ui.current?.channel).toBe('c2');
		expect(ui.current?.muted).toBe(true);
		expect(ui.current?.phase).not.toBe('reconnecting');
		await ui.leave();
		expect(ui.current).toBeNull();
		expect(engine.calls.at(-1)).toBe('leave');
	});

	it('Leave while reconnecting ends the call', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		engine.me = null;
		engine.callState = { ...engine.callState!, reconnecting: true };
		engine.fire();
		await ui.leave();
		expect(ui.current).toBeNull();
		expect(engine.calls.at(-1)).toBe('leave');
	});

	it('a mute whose request fails still shows muted (the microphone is off)', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		engine.failSelf = 'host unreachable';
		await ui.toggleMute();
		expect(ui.error).toBe('host unreachable');
		expect(ui.current?.muted).toBe(true);
	});

	it('Leave while the join is pending: the join ends quietly and nothing is left on screen', async () => {
		const { engine, ui } = start();
		let release!: () => void;
		engine.holdJoin = new Promise<void>((r) => (release = r));
		const joining = ui.join('c1');
		await Promise.resolve();
		await ui.leave();
		release();
		await joining;
		expect(ui.current).toBeNull();
		expect(ui.error).toBeNull();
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

	it('turns the camera on and off from the panel', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		await ui.toggleCamera();
		expect(engine.calls.at(-1)).toBe('camera true');
		expect(ui.current?.camera).toBe(true);
		await ui.toggleCamera();
		expect(engine.calls.at(-1)).toBe('camera false');
		expect(ui.current?.camera).toBe(false);
	});

	it('shows the tiles of the call and arranges them: the screen share is the big one', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		const tile = (id: string, kind: 'camera' | 'screen', connectionId: string): VoiceTile => ({ id, fid: id + '@x', kind, local: false, stream: null, connectionId });
		engine.videos = [tile('3', 'camera', 'cb'), tile('4', 'screen', 'ca')];
		engine.fire();
		expect(ui.tiles.map((t) => t.id)).toEqual(['3', '4']);
		expect(ui.layout).toEqual({ main: '4', others: ['3'] });
		ui.focus('3');
		expect(ui.layout.main).toBe('3');
		ui.focus('3');
		expect(ui.layout.main).toBe('4');
	});

	it('subscribes to the layer that fits the size shown, and pauses hidden tiles', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		const tile = (id: string): VoiceTile => ({ id, fid: id + '@x', kind: 'camera', local: false, stream: null, connectionId: 'c' + id });
		engine.videos = [tile('3'), tile('5')];
		engine.fire();
		ui.report('3', 400, true);
		ui.report('5', 400, true);
		ui.report('5', 400, false);
		expect(engine.calls.filter((c) => c.startsWith('subscribe')).at(-1)).toBe('subscribe 3=h,5=off');
		ui.report('3', 200, true);
		expect(engine.calls.filter((c) => c.startsWith('subscribe')).at(-1)).toBe('subscribe 3=q,5=off');
	});

	it('does not repeat a subscription that did not change', async () => {
		const { engine, ui } = start();
		await ui.join('c1');
		engine.videos = [{ id: '3', fid: 'a@x', kind: 'camera', local: false, stream: null, connectionId: 'ca' }];
		engine.fire();
		ui.report('3', 400, true);
		const n = engine.calls.filter((c) => c.startsWith('subscribe')).length;
		ui.report('3', 410, true);
		expect(engine.calls.filter((c) => c.startsWith('subscribe')).length).toBe(n);
	});

	it('finds the room a member is in and offers the moderator lines by permission', async () => {
		const { engine, ui } = start();
		engine.rooms['c2'] = [engine.state('amy@x', 'c2', { server_mute: true })];
		engine.fire();
		const voiceChannels = [
			{ id: 'c1', name: 'lounge' },
			{ id: 'c2', name: 'music' }
		];
		const s = ui.subjectOf('amy@x', 'me@x', voiceChannels, { muteMembers: true, deafenMembers: false, moveMembers: true });
		expect(s).toMatchObject({ inRoom: 'c2', isMe: false, mute: true, deafen: false, move: true, serverMuted: true, serverDeaf: false });
		expect(s.others.map((o) => o.id)).toEqual(['c1', 'c2']);
		expect(ui.subjectOf('bob@x', 'me@x', voiceChannels, { muteMembers: true }).inRoom).toBeNull();
	});

	it('runs a moderator line: mute toggles, move, disconnect', async () => {
		const { engine, ui } = start();
		engine.rooms['c2'] = [engine.state('amy@x', 'c2')];
		engine.fire();
		const s = ui.subjectOf('amy@x', 'me@x', [{ id: 'c2', name: 'music' }], { muteMembers: true, deafenMembers: true, moveMembers: true });
		await ui.moderate(s, { kind: 'mute' }, 'amy@x');
		await ui.moderate(s, { kind: 'deafen' }, 'amy@x');
		await ui.moderate(s, { kind: 'move', to: 'c1', name: 'lounge' }, 'amy@x');
		await ui.moderate(s, { kind: 'disconnect' }, 'amy@x');
		expect(engine.calls.slice(-4)).toEqual([
			'moderate c2 amy@x {"server_mute":true}',
			'moderate c2 amy@x {"server_deaf":true}',
			'move c2 amy@x c1',
			'disconnect c2 amy@x'
		]);
	});

	it('lists devices and passes a choice on', async () => {
		const { engine, ui } = start();
		await ui.loadDevices();
		expect(ui.devices?.mics[0].label).toBe('Mic 1');
		await ui.chooseDevice('mic', 'm2');
		expect(engine.calls.at(-1)).toBe('device mic m2');
	});
});

const dmCall = (over: Partial<CallInfo> = {}): CallInfo => ({
	id: 'k1',
	channel_id: 'dm1',
	started_by: 'alice@x',
	started_at: 1_000,
	ended_at: null,
	ringing: ['bob@x'],
	participants: ['alice@x'],
	joined: ['alice@x'],
	declined: [],
	missed: [],
	...over
});

describe('VoiceUi joining', () => {
	it('keeps the panel when the host says something while the join is not answered yet', async () => {
		const { engine, ui } = start();
		const join = engine.join.bind(engine);
		engine.join = async (channel, opts) => {
			// A DM call: the host's call events arrive before the join answer, and the cache has no own state yet.
			engine.fire();
			expect(ui.current?.channel).toBe(channel);
			await join(channel, opts);
		};
		await ui.join('dm1', true);
		expect(ui.current?.channel).toBe('dm1');
	});
});

describe('VoiceUi incoming calls', () => {
	it('shows a ring, declines it, then accepts a second call', async () => {
		const { engine, ui } = start();
		void ui.supported;
		engine.say({ type: 'ring', call: dmCall(), muted: false });
		expect(ui.incoming).toEqual([{ callId: 'k1', channel: 'dm1', from: 'alice@x', muted: false }]);
		expect(ui.ringing?.from).toBe('alice@x');

		await ui.decline('dm1');
		expect(engine.calls).toContain('decline dm1');
		expect(ui.incoming).toEqual([]);

		engine.say({ type: 'ring', call: dmCall({ id: 'k2' }), muted: false });
		expect(ui.ringing?.callId).toBe('k2');
		await ui.accept('dm1');
		expect(engine.calls).toContain('join dm1 mute=false deaf=false');
		expect(engine.calls.some((c) => c.endsWith(' ring'))).toBe(false);
		expect(ui.incoming).toEqual([]);
		expect(ui.current?.channel).toBe('dm1');
	});

	it('a stop from the host (answered elsewhere, timeout) clears the ring', () => {
		const { engine, ui } = start();
		void ui.supported;
		engine.say({ type: 'ring', call: dmCall(), muted: true });
		expect(ui.ringing?.muted).toBe(true);
		engine.say({ type: 'ringStop', channelId: 'dm1', callId: 'k1', reason: 'answered' });
		expect(ui.ringing).toBeUndefined();
	});

	it('a call from somebody blocked does not ring, also when the list comes after it', () => {
		const blocked: string[] = [];
		const { engine, ui } = start(() => blocked);
		void ui.supported;
		engine.say({ type: 'ring', call: dmCall(), muted: false });
		expect(ui.ringing?.callId).toBe('k1');
		blocked.push('alice@x');
		expect(ui.ringing).toBeUndefined();
		engine.say({ type: 'ring', call: dmCall({ id: 'k2', channel_id: 'group1', started_by: 'carol@x' }), muted: false });
		expect(ui.ringing?.callId).toBe('k2');
	});

	it('starting a call joins with ring on, and a join of a voice channel does not ring', async () => {
		const { engine, ui } = start();
		await ui.startCall('dm1');
		expect(engine.calls).toContain('join dm1 mute=false deaf=false ring');
		await ui.leave();
		await ui.join('c1');
		expect(engine.calls).toContain('join c1 mute=false deaf=false');
	});

	it('knows the live call of a DM and keeps its ended calls as records', async () => {
		const { engine, ui } = start();
		void ui.supported;
		engine.live = [dmCall()];
		expect(ui.callIn('dm1')?.id).toBe('k1');
		expect(ui.callIn('other')).toBeUndefined();
		engine.ended = [dmCall({ id: 'old', ended_at: 5 })];
		await ui.loadRecords('dm1');
		expect(ui.recordsIn('dm1').map((c) => c.id)).toEqual(['old']);
		engine.say({ type: 'changed', name: 'call.end', call: dmCall({ id: 'k1', ended_at: 9, ringing: [] }) });
		expect(ui.recordsIn('dm1').map((c) => c.id)).toEqual(['k1', 'old']);
		engine.say({ type: 'changed', name: 'call.end', call: dmCall({ id: 'k1', ended_at: 9, ringing: [] }) });
		expect(ui.recordsIn('dm1')).toHaveLength(2);
	});

	it('keeps a call that ends while the records are on their way, the first time and later', async () => {
		const { engine, ui } = start();
		void ui.supported;
		for (const [id, before] of [['k1', []], ['k2', ['k1', 'old']]] as const) {
			let answer!: () => void;
			const page = { items: [...(before.length ? [dmCall({ id: 'k1', ended_at: 9 })] : []), dmCall({ id: 'old', ended_at: 5 })], next: null };
			engine.records = () => new Promise((r) => (answer = () => r(page)));
			const load = ui.loadRecords('dm1');
			engine.say({ type: 'changed', name: 'call.end', call: dmCall({ id, ended_at: 9, ringing: [] }) });
			answer();
			await load;
			expect(ui.recordsIn('dm1').map((c) => c.id)).toEqual([id, ...(before.length ? before : ['old'])]);
		}
	});
});

describe('VoiceUi rings and unsupported browsers (V1r6)', () => {
	it('listens for rings once the ring is read, without any other voice call', () => {
		const { engine, ui } = start();
		void ui.ringing;
		engine.say({ type: 'ring', call: dmCall(), muted: false });
		expect(ui.ringing?.callId).toBe('k1');
	});

	it('does not join where the browser cannot encrypt calls', async () => {
		const { engine, ui } = start();
		engine.unsupported = () => 'No encoded transforms.';
		await ui.join('c1');
		expect(engine.calls.some((c) => c.startsWith('join'))).toBe(false);
		expect(ui.error).toBe('No encoded transforms.');
		expect(ui.current).toBeNull();
	});

	describe('own choice under a moderator (V1t4a, CC1)', () => {
		it('Undeafen under a server deafen keeps a self-mute', async () => {
			const { engine, ui } = start();
			await ui.join('c1');
			await ui.toggleMute();
			engine.me = { ...engine.me!, server_deaf: true };
			engine.fire();
			expect(ui.current).toMatchObject({ muted: true, deafened: true });
			await ui.toggleDeafen();
			// Not deafened by the user: the button changes nothing the user did not choose to deafen.
			expect(engine.calls.at(-1)).not.toBe('self c1 false false');
			expect(engine.callState?.selfMute).toBe(true);
		});

		it('a server mute does not stop the user from muting herself', async () => {
			const { engine, ui } = start();
			await ui.join('c1');
			engine.me = { ...engine.me!, server_mute: true };
			engine.fire();
			expect(ui.current?.muted).toBe(true);
			await ui.toggleMute();
			expect(engine.calls.at(-1)).toBe('self c1 true false');
			await ui.toggleMute();
			expect(engine.calls.at(-1)).toBe('self c1 false false');
		});

		it('Mute under a server deafen does not deafen the user herself', async () => {
			const { engine, ui } = start();
			await ui.join('c1');
			engine.me = { ...engine.me!, server_deaf: true };
			engine.fire();
			// The room still hears her: not shown as muted.
			expect(ui.current).toMatchObject({ muted: false, deafened: true });
			await ui.toggleMute();
			expect(engine.calls.at(-1)).toBe('self c1 true false');
		});
	});

	describe('a call core has and the page did not leave (V1t4a, CC2 safety net)', () => {
		it('shows the call; a left call is not shown again', async () => {
			const { engine, ui } = start();
			void ui.supported;
			engine.callState = { channel: 'c9', reconnecting: false, selfMute: false, selfDeaf: false };
			engine.me = engine.state('me@x', 'c9');
			engine.fire();
			expect(ui.current?.channel).toBe('c9');
			await ui.leave();
			engine.callState = { channel: 'c9', reconnecting: false, selfMute: false, selfDeaf: false };
			engine.fire();
			expect(ui.current).toBeNull();
		});
	});

	it('shows a ring that came before anybody listened, also when the account is known later', async () => {
		const e = new FakeEngine();
		e.live = [{ id: 'k1', channel_id: 'd1', started_by: 'bob@x', started_at: 1, ringing: ['alice@x'], joined: [], declined: [], missed: [] } as unknown as CallInfo];
		let me = 'alice@x';
		const v = new VoiceUi(() => e, (f) => f, () => me);
		expect(v.ringing).toBeUndefined();
		await Promise.resolve();
		expect(v.ringing?.callId).toBe('k1');

		me = '';
		const late = new VoiceUi(() => e, (f) => f, () => me);
		void late.ringing;
		await Promise.resolve();
		expect(late.ringing).toBeUndefined();
		me = 'alice@x';
		late.readRings();
		expect(late.ringing?.callId).toBe('k1');
	});
});

describe('VoiceUi calls in a conversation', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	const dms: Record<string, { group: boolean; name: string }> = { dm1: { group: false, name: 'alice' }, g1: { group: true, name: 'Lunch' } };
	const setup = () => {
		const engine = new FakeEngine();
		engine.media = { state: 'connected', keysReady: true };
		const ui = new VoiceUi(() => engine, (fid) => fid.split('@')[0], () => 'me@x', () => [], (c) => dms[c]);
		return { engine, ui };
	};
	const mine = (over: Partial<CallInfo> = {}) => dmCall({ started_by: 'me@x', ringing: ['alice@x'], participants: ['me@x'], joined: ['me@x'], ...over });
	const comes = (engine: FakeEngine, channel = 'dm1') => {
		engine.rooms[channel] = [...engine.rooms[channel], engine.state('alice@x', channel)];
		engine.fire();
	};
	const goes = (engine: FakeEngine, reason: string, channel = 'dm1') => {
		engine.rooms[channel] = engine.rooms[channel].filter((s) => s.fid !== 'alice@x');
		engine.say({ type: 'left', channelId: channel, connectionId: 'c-alice@x', fid: 'alice@x', reason });
		engine.fire();
	};

	it('says it is calling until somebody else is in the call', async () => {
		const { engine, ui } = setup();
		await ui.startCall('dm1');
		expect(ui.current).toMatchObject({ calling: true, text: 'Calling alice...' });
		comes(engine);
		expect(ui.current).toMatchObject({ calling: false, text: 'Voice connected' });
		goes(engine, 'timeout');
		expect(ui.current?.text).toBe('Voice connected');
	});

	it('names nobody for a group, and calls nobody from a voice channel or when answering', async () => {
		const { engine, ui } = setup();
		await ui.startCall('g1');
		expect(ui.current?.text).toBe('Calling...');
		await ui.join('v1');
		expect(ui.current).toMatchObject({ calling: false, text: 'Voice connected' });
		await ui.accept('dm1');
		expect(ui.current).toMatchObject({ calling: false, text: 'Voice connected' });
		expect(engine.calls).toContain('join dm1 mute=false deaf=false');
	});

	it.each([
		['declined', 'alice declined the call.'],
		['missed', 'alice did not answer.']
	] as const)('leaves a call between two that was %s, and says so', async (list, text) => {
		const { engine, ui } = setup();
		await ui.startCall('dm1');
		const call = mine({ ringing: [], [list]: ['alice@x'] });
		engine.live = [call];
		engine.say({ type: 'changed', name: 'call.update', call });
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current).toBeNull();
		expect(engine.calls.filter((c) => c === 'leave')).toHaveLength(1);
		expect(ui.notice).toEqual({ channel: 'dm1', text });
		// The next call starts without it.
		engine.live = [];
		await ui.startCall('dm1');
		expect(ui.notice).toBeNull();
		expect(ui.current?.calling).toBe(true);
	});

	// One who blocked the caller is never rung, so the host says neither "declined" nor "missed".
	it('gives a call between two up when nothing is heard of the other one', async () => {
		const { engine, ui } = setup();
		await ui.startCall('dm1');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(ui.current?.calling).toBe(true);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(ui.current).toBeNull();
		expect(ui.notice?.text).toBe('alice did not answer.');

		await ui.startCall('dm1');
		comes(engine);
		await vi.advanceTimersByTimeAsync(70_000);
		expect(ui.current?.channel).toBe('dm1');
		await ui.startCall('g1');
		await vi.advanceTimersByTimeAsync(70_000);
		expect(ui.current?.channel).toBe('g1');
	});

	it('keeps a group call that somebody declined, and a call an older one says was declined', async () => {
		const { engine, ui } = setup();
		await ui.startCall('g1');
		const group = mine({ channel_id: 'g1', ringing: [], declined: ['alice@x'] });
		engine.live = [group];
		engine.say({ type: 'changed', name: 'call.update', call: group });
		expect(ui.current?.channel).toBe('g1');

		await ui.startCall('dm1');
		engine.live = [mine({ id: 'new' })];
		engine.say({ type: 'changed', name: 'call.update', call: mine({ id: 'old', ringing: [], declined: ['alice@x'] }) });
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current?.channel).toBe('dm1');
		expect(ui.notice).toBeNull();
	});

	it('ends a call between two when the other one leaves it, once', async () => {
		const { engine, ui } = setup();
		await ui.startCall('dm1');
		comes(engine);
		goes(engine, 'left');
		goes(engine, 'left');
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current).toBeNull();
		expect(engine.calls.filter((c) => c === 'leave')).toHaveLength(1);
		expect(ui.notice).toEqual({ channel: 'dm1', text: 'alice left the call.' });
		ui.dismissNotice();
		expect(ui.notice).toBeNull();
	});

	it.each(['timeout', 'disconnected', 'media_failed'])('waits for one who was lost (%s)', async (reason) => {
		const { engine, ui } = setup();
		await ui.startCall('dm1');
		comes(engine);
		goes(engine, reason);
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current?.channel).toBe('dm1');
		expect(ui.notice).toBeNull();
	});

	// The host ends the connection as replaced when the same account joins elsewhere.
	it('goes on when the other one was replaced and is in the room again', async () => {
		const { engine, ui } = setup();
		await ui.startCall('dm1');
		comes(engine);
		goes(engine, 'replaced');
		comes(engine);
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current?.channel).toBe('dm1');
		expect(ui.notice).toBeNull();
	});

	it('ends when the other one was replaced and did not come back: gone to another call', async () => {
		const { engine, ui } = setup();
		await ui.startCall('dm1');
		comes(engine);
		goes(engine, 'replaced');
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current).toBeNull();
		expect(ui.notice).toEqual({ channel: 'dm1', text: 'alice left the call.' });
	});

	const groupCall = (over: Partial<CallInfo> = {}) => mine({ id: 'kg', channel_id: 'g1', ...over });
	const tell = (engine: FakeEngine, call: CallInfo, name: 'call.create' | 'call.update' | 'call.end' = 'call.update') => {
		engine.live = name === 'call.end' ? [] : [call];
		engine.say({ type: 'changed', name, call });
	};
	/** The host ends the call: this device's connection goes, then the call is told as over. */
	const hostEnds = (engine: FakeEngine, call: CallInfo) => {
		engine.me = null;
		engine.callState = null;
		engine.rooms[call.channel_id] = [];
		engine.fire();
		tell(engine, { ...call, ended_at: 9 }, 'call.end');
	};

	it('waits for others in a group when the ringing stops, and says when the host ends it unanswered', async () => {
		const { engine, ui } = setup();
		await ui.startCall('g1');
		tell(engine, groupCall(), 'call.create');
		expect(ui.current?.text).toBe('Calling...');
		tell(engine, groupCall({ ringing: [], declined: ['alice@x'] }));
		expect(ui.current).toMatchObject({ calling: true, text: 'Waiting for others' });
		engine.fire();
		expect(ui.current?.text).toBe('Waiting for others');
		await vi.advanceTimersByTimeAsync(200_000);
		expect(ui.current?.channel).toBe('g1');
		hostEnds(engine, groupCall({ ringing: [] }));
		expect(ui.current).toBeNull();
		expect(ui.notice).toEqual({ channel: 'g1', text: 'Nobody answered.' });
	});

	it('waits for others in a group where nothing was heard of anybody', async () => {
		const { engine, ui } = setup();
		await ui.startCall('g1');
		engine.live = [groupCall()];
		await vi.advanceTimersByTimeAsync(70_000);
		expect(ui.current?.text).toBe('Waiting for others');
		hostEnds(engine, groupCall({ ringing: [] }));
		expect(ui.notice?.text).toBe('Nobody answered.');
	});

	it('says nothing of a group call that somebody came into, was left here, or is an older one', async () => {
		const { engine, ui } = setup();
		const stopped = groupCall({ ringing: [], missed: ['alice@x'] });
		// Somebody came.
		await ui.startCall('g1');
		tell(engine, stopped);
		comes(engine, 'g1');
		expect(ui.current?.text).toBe('Voice connected');
		hostEnds(engine, { ...stopped, joined: ['me@x', 'alice@x'] });
		expect(ui.notice).toBeNull();
		// Left here.
		await ui.startCall('g1');
		tell(engine, stopped);
		await ui.leave();
		tell(engine, { ...stopped, ended_at: 9 }, 'call.end');
		expect(ui.notice).toBeNull();
		// Told again after a break, about a call before this one.
		await ui.startCall('g1');
		tell(engine, stopped);
		engine.say({ type: 'changed', name: 'call.end', call: groupCall({ id: 'old', ringing: [], ended_at: 2 }) });
		expect(ui.notice).toBeNull();
		expect(ui.current?.text).toBe('Waiting for others');
	});

	it('does not end on old news: back again, a connection this call never had, or oneself', async () => {
		const { engine, ui } = setup();
		await ui.startCall('dm1');
		// Told again after a break, about a call before this one.
		goes(engine, 'left');
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current?.calling).toBe(true);
		// Left, and here again before it is acted on.
		comes(engine);
		goes(engine, 'left');
		comes(engine);
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current?.channel).toBe('dm1');
		// Another device of this account goes.
		engine.say({ type: 'left', channelId: 'dm1', connectionId: 'c-me@x', fid: 'me@x', reason: 'left' });
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current?.channel).toBe('dm1');
	});

	it('keeps a group call when somebody leaves', async () => {
		const { engine, ui } = setup();
		await ui.startCall('g1');
		comes(engine, 'g1');
		goes(engine, 'left', 'g1');
		await vi.advanceTimersByTimeAsync(2000);
		expect(ui.current?.channel).toBe('g1');
	});
});
