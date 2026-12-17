// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { medias, FakeMedia } = vi.hoisted(() => {
const medias: InstanceType<typeof FakeMedia>[] = [];
class FakeMedia {
	closed = false;
	deafened: boolean | null = null;
	senders: string[] = [];
	constructor(
		public ice: unknown,
		public hooks: Record<string, (...a: unknown[]) => unknown>,
		public mic: unknown
	) {
		medias.push(this);
	}
	close() {
		this.closed = true;
	}
	setDeafened(d: boolean) {
		this.deafened = d;
	}
	async setSink() {}
	setTracks() {}
	addSender(_t: unknown, kind: string) {
		if (this.closed) throw new Error('InvalidStateError');
		this.senders.push(kind);
		return { sender: { getParameters: () => ({}), setParameters: async () => {} } };
	}
	removeSender() {}
	pc = {};
	sframe = {};
}
	return { medias, FakeMedia };
});
vi.mock('./browser-media', () => ({ BrowserMedia: FakeMedia, SIMULCAST: [] }));
vi.mock('./sframe', () => ({ encodedTransformSupported: () => true }));

import { WasmVoiceEngine } from './engine';

const track = (kind: string) => {
	const t = { kind, enabled: true, stopped: false, stop: () => (t.stopped = true), getSettings: () => ({ height: 720 }), onended: null as unknown };
	return t;
};
class FakeStream {
	constructor(public tracks: ReturnType<typeof track>[] = []) {}
	getAudioTracks() {
		return this.tracks.filter((t) => t.kind === 'audio');
	}
	getVideoTracks() {
		return this.tracks.filter((t) => t.kind === 'video');
	}
	getTracks() {
		return this.tracks;
	}
}

const state = (channel: string, conn: string, over: Record<string, unknown> = {}) => ({
	channel_id: channel,
	connection_id: conn,
	self_mute: false,
	self_deaf: false,
	...over
});
const join = (channel: string, conn: string, over: Record<string, unknown> = {}) => ({ state: state(channel, conn, over), participants: [], ice_servers: [], expires_at: 0, call: null });

function setup() {
	const cams: ReturnType<typeof track>[] = [];
	let openCam: (() => void) | null = null;
	const getUserMedia = vi.fn(async (c: { audio?: unknown; video?: unknown }) => {
		if (c.audio) return new FakeStream([track('audio')]);
		const t = track('video');
		cams.push(t);
		if (openCam === null) return new FakeStream([t]);
		return new Promise<FakeStream>((resolve) => (openCam = () => resolve(new FakeStream([t]))));
	});
	vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
	vi.stubGlobal('MediaStream', FakeStream);
	const chat = {
		calls: [] as string[],
		joinVoice: vi.fn(async (channel: string, _o: unknown, make: (j: ReturnType<typeof join>) => unknown) => {
			const j = join(channel, 'conn-' + channel);
			await make(j);
			return j;
		}),
		leaveVoice: vi.fn(async () => {}),
		voiceTracks: vi.fn(() => []),
		voiceNegotiationNeeded: vi.fn(async () => {}),
		voiceMediaState: vi.fn(async () => {}),
		voiceSubscribe: vi.fn(),
		setVoiceSelf: vi.fn(async () => ({}))
	};
	const engine = new WasmVoiceEngine(chat as never);
	return { engine, chat, cams, holdCamera: () => (openCam = () => {}), release: () => (openCam as (() => void) | null)?.() };
}

beforeEach(() => {
	medias.length = 0;
});

const opts = { selfMute: false, selfDeaf: false };

describe('WasmVoiceEngine after a moderator move (V1r6, v1g 1)', () => {
	it('follows core into the new room: signalling, subscribe and leave go there', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		// Core rejoins the target room with the same factory.
		const make = chat.joinVoice.mock.calls[0][2];
		await make(join('B', 'conn-B'));
		const hooks = medias.at(-1)!.hooks;
		hooks.negotiationNeeded();
		expect(chat.voiceNegotiationNeeded).toHaveBeenCalledWith('B');
		engine.subscribe([{ mid: '1', layer: 'h' }]);
		expect(chat.voiceSubscribe).toHaveBeenCalledWith('B', [{ mid: '1', layer: 'h' }]);
		await engine.leave();
		expect(chat.leaveVoice).toHaveBeenCalledWith('B');
	});

	it('a later disconnect in the new room ends the call and stops the microphone', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		const mic = medias[0].mic as ReturnType<typeof track>;
		await chat.joinVoice.mock.calls[0][2](join('B', 'conn-B'));
		engine.handle({ type: 'voiceDisconnected', host: 'h', channel_id: 'B', connection_id: 'conn-B', reason: 'kicked', to_channel_id: null, by: null } as never);
		expect(mic.stopped).toBe(true);
	});
});

describe('WasmVoiceEngine local mute after a rejoin (v1g 3)', () => {
	it('follows the state core rejoined with, so it matches the panel', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		await engine.setSelf('A', false, true);
		const mic = medias[0].mic as ReturnType<typeof track>;
		expect(mic.enabled).toBe(false);
		// Lost connection: core rejoins with the original options (undeafened).
		await chat.joinVoice.mock.calls[0][2](join('A', 'conn-2', { self_deaf: false, self_mute: false }));
		expect(mic.enabled).toBe(true);
		expect(medias.at(-1)!.deafened).toBe(false);
	});
});

describe('WasmVoiceEngine camera prompt (v1g 2)', () => {
	it('stops a camera that opens after the call ended', async () => {
		const { engine, cams, holdCamera, release } = setup();
		await engine.join('A', opts);
		holdCamera();
		const on = engine.setCamera(true);
		await engine.leave();
		release();
		await on;
		expect(cams).toHaveLength(1);
		expect(cams[0].stopped).toBe(true);
	});

	it('stops a camera that opens after a reconnect replaced the media', async () => {
		const { engine, chat, cams, holdCamera, release } = setup();
		await engine.join('A', opts);
		holdCamera();
		const on = engine.setCamera(true);
		await chat.joinVoice.mock.calls[0][2](join('A', 'conn-2'));
		release();
		await on;
		expect(cams[0].stopped).toBe(true);
		expect(medias.at(-1)!.senders).not.toContain('camera');
	});

	it('a second click while the prompt is open opens nothing', async () => {
		const { engine, cams, holdCamera, release } = setup();
		await engine.join('A', opts);
		holdCamera();
		const first = engine.setCamera(true);
		await engine.setCamera(true);
		release();
		await first;
		expect(cams).toHaveLength(1);
		expect(medias[0].senders.filter((k) => k === 'camera')).toHaveLength(1);
	});
});

describe('WasmVoiceEngine leaving while a join is pending (v1g 4)', () => {
	it('waits for the join to settle, then leaves that room', async () => {
		const { engine, chat } = setup();
		let finish!: () => void;
		chat.joinVoice.mockImplementationOnce(async (channel, _o, make) => {
			const j = join(channel, 'conn-' + channel);
			await new Promise<void>((r) => (finish = r));
			await make(j);
			return j;
		});
		const joining = engine.join('A', opts);
		await vi.waitFor(() => expect(finish).toBeDefined());
		const leaving = engine.leave();
		await Promise.resolve();
		expect(chat.leaveVoice).not.toHaveBeenCalled();
		finish();
		await joining;
		await leaving;
		expect(chat.leaveVoice).toHaveBeenCalledWith('A');
		expect(medias.every((m) => m.closed)).toBe(true);
	});
});
