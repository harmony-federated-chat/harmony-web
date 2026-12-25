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
	quieted = false;
	quiet() {
		this.quieted = true;
	}
	held = false;
	hold() {
		this.held = true;
		return () => {
			this.held = false;
			this.close();
		};
	}
	close() {
		if (!this.held) this.closed = true;
	}
	setDeafened(d: boolean) {
		this.deafened = d;
	}
	async setSink() {}
	async replaceMic() {}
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
		/** The client library's call state. */
		call: null as { channel_id: string; reconnecting: boolean; self_mute: boolean; self_deaf: boolean } | null,
		voiceCall: vi.fn(() => chat.call),
		joinVoice: vi.fn(async (channel: string, _o: unknown, make: (j: ReturnType<typeof join>) => unknown) => {
			const j = join(channel, 'conn-' + channel);
			chat.call = { channel_id: channel, reconnecting: false, self_mute: false, self_deaf: false };
			await make(j);
			return j;
		}),
		leaveVoice: vi.fn(async () => {
			chat.call = null;
		}),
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
		chat.call = { ...chat.call!, channel_id: 'B' };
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
		chat.call = null;
		engine.handle({ type: 'voiceDisconnected', host: 'h', channel_id: 'B', connection_id: 'conn-B', reason: 'kicked', to_channel_id: null, by: null } as never);
		expect(mic.stopped).toBe(true);
	});

	it('a move whose join failed (core has no call any more) ends the call', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		const mic = medias[0].mic as ReturnType<typeof track>;
		// The disconnect names the room moved to, which was never joined: only the call state tells.
		engine.handle({ type: 'voiceDisconnected', host: 'h', channel_id: 'B', connection_id: 'conn-A', reason: 'moved', to_channel_id: null, by: null } as never);
		expect(mic.stopped).toBe(false);
		chat.call = null;
		engine.handle({ type: 'voiceDisconnected', host: 'h', channel_id: 'B', connection_id: 'conn-A', reason: 'moved', to_channel_id: null, by: null } as never);
		expect(mic.stopped).toBe(true);
	});
});

describe('WasmVoiceEngine local mute after a rejoin (V1t1a, v1g 3)', () => {
	it('a muted microphone stays off through a second makeMedia call, whatever the host reports', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		await engine.setSelf('A', true, false);
		const mic = medias[0].mic as ReturnType<typeof track>;
		expect(mic.enabled).toBe(false);
		// Lost connection or a move: the host's state of the new connection says unmuted.
		await chat.joinVoice.mock.calls[0][2](join('A', 'conn-2', { self_deaf: false, self_mute: false }));
		expect(mic.enabled).toBe(false);
		expect(engine.call()?.selfMute).toBe(true);
		// Only the user's own choice turns it on again.
		await engine.setSelf('A', false, false);
		expect(mic.enabled).toBe(true);
	});

	it('a deafened user stays deafened through a second makeMedia call', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		await engine.setSelf('A', true, true);
		await chat.joinVoice.mock.calls[0][2](join('A', 'conn-2'));
		expect(medias.at(-1)!.deafened).toBe(true);
		expect((medias[0].mic as ReturnType<typeof track>).enabled).toBe(false);
	});

	it('muting takes effect before the host answers; unmuting waits for it', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		const mic = medias[0].mic as ReturnType<typeof track>;
		let answer!: () => void;
		chat.setVoiceSelf.mockImplementationOnce(() => new Promise((r) => (answer = () => r({}))));
		const muting = engine.setSelf('A', true, false);
		expect(mic.enabled).toBe(false);
		answer();
		await muting;
		chat.setVoiceSelf.mockImplementationOnce(() => new Promise((r) => (answer = () => r({}))));
		const unmuting = engine.setSelf('A', false, false);
		expect(mic.enabled).toBe(false);
		answer();
		await unmuting;
		expect(mic.enabled).toBe(true);
	});

	it('a failed mute request leaves the microphone off and the call muted', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		chat.setVoiceSelf.mockRejectedValueOnce(new Error('unreachable'));
		await expect(engine.setSelf('A', true, false)).rejects.toThrow('unreachable');
		expect((medias[0].mic as ReturnType<typeof track>).enabled).toBe(false);
		expect(engine.call()?.selfMute).toBe(true);
	});

	it('a failed unmute request keeps the microphone off', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		await engine.setSelf('A', true, false);
		chat.setVoiceSelf.mockRejectedValueOnce(new Error('unreachable'));
		await expect(engine.setSelf('A', false, false)).rejects.toThrow('unreachable');
		expect((medias[0].mic as ReturnType<typeof track>).enabled).toBe(false);
		expect(engine.call()?.selfMute).toBe(true);
	});
});

describe('WasmVoiceEngine leaving while core joins (V1t1a)', () => {
	it('silences the microphone at once and keeps it off when makeMedia runs meanwhile', async () => {
		const { engine, chat } = setup();
		let finish!: () => void;
		let make!: (j: ReturnType<typeof join>) => unknown;
		chat.joinVoice.mockImplementationOnce(async (channel, _o, m) => {
			make = m;
			await new Promise<void>((r) => (finish = r));
			return join(channel, 'conn-' + channel);
		});
		const joining = engine.join('A', opts);
		await vi.waitFor(() => expect(finish).toBeDefined());
		const mic = engine['mic'] as unknown as ReturnType<typeof track>;
		expect(mic.enabled).toBe(true);
		const leaving = engine.leave();
		expect(mic.enabled).toBe(false);
		await make(join('A', 'conn-A'));
		expect(mic.enabled).toBe(false);
		finish();
		await joining;
		await leaving;
	});
});

describe('WasmVoiceEngine while the microphone prompt is open (V1t1a, v1g 4)', () => {
	function held() {
		const t = setup();
		const mics: ReturnType<typeof track>[] = [];
		const answers: (() => void)[] = [];
		const gum = vi.fn(() => new Promise<FakeStream>((resolve) => {
			const m = track('audio');
			mics.push(m);
			answers.push(() => resolve(new FakeStream([m])));
		}));
		vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: gum } });
		return { ...t, mics, answers };
	}

	it('Leave while the prompt is open: the join ends quietly, the track is stopped, nothing is joined', async () => {
		const { engine, chat, mics, answers } = held();
		const joining = engine.join('A', opts);
		await vi.waitFor(() => expect(answers).toHaveLength(1));
		await engine.leave();
		answers[0]();
		await expect(joining).resolves.toBeUndefined();
		expect(mics[0].stopped).toBe(true);
		expect(chat.joinVoice).not.toHaveBeenCalled();
		expect(engine.call()).toBeNull();
	});

	it('a second join while the prompt is open: only the newer one joins, the older track is stopped', async () => {
		const { engine, chat, mics, answers } = held();
		const first = engine.join('A', opts);
		await vi.waitFor(() => expect(answers).toHaveLength(1));
		const second = engine.join('B', opts);
		await vi.waitFor(() => expect(answers).toHaveLength(2));
		answers[0]();
		await first;
		expect(mics[0].stopped).toBe(true);
		expect(chat.joinVoice).not.toHaveBeenCalled();
		answers[1]();
		await second;
		expect(mics[1].stopped).toBe(false);
		expect(chat.joinVoice).toHaveBeenCalledTimes(1);
		expect(chat.joinVoice.mock.calls[0][0]).toBe('B');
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

describe('WasmVoiceEngine leaving', () => {
	// The host sees the media close and would take the leave for a lost connection.
	it('tells the host before the connection closes, with the microphone off already', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		const mic = medias[0].mic as ReturnType<typeof track>;
		let told: { closed: boolean; stopped: boolean } | undefined;
		chat.leaveVoice.mockImplementationOnce(async () => {
			// The client library closes the media itself before it says it leaves.
			medias[0].close();
			told = { closed: medias[0].closed, stopped: mic.stopped };
			chat.call = null;
		});
		await engine.leave();
		expect(told).toEqual({ closed: false, stopped: true });
		expect(medias[0].closed).toBe(true);
	});

	it('closes the media when the host does not answer', async () => {
		vi.useFakeTimers();
		const { engine, chat } = setup();
		await engine.join('A', opts);
		chat.leaveVoice.mockImplementationOnce(() => new Promise<void>(() => {}));
		void engine.leave();
		await vi.advanceTimersByTimeAsync(5000);
		expect(medias[0].closed).toBe(true);
		vi.useRealTimers();
	});
});

describe('WasmVoiceEngine closing review (V1t4a)', () => {
	it('CC3: a media callback of a join that is no longer the newest makes no media and keeps the newer one', async () => {
		const { engine, chat } = setup();
		const makes: Record<string, (j: ReturnType<typeof join>) => unknown> = {};
		chat.joinVoice.mockImplementation(async (channel, _o, make) => {
			makes[channel] = make;
			const j = join(channel, 'conn-' + channel);
			chat.call = { channel_id: channel, reconnecting: false, self_mute: false, self_deaf: false };
			await make(j);
			return j;
		});
		await engine.join('A', opts);
		await engine.join('B', opts);
		const before = medias.length;
		const live = medias[before - 1];
		// Core's rejoin or move join of A answers late.
		await expect((async () => makes['A'](join('A', 'conn-A2')))()).rejects.toThrow();
		expect(medias).toHaveLength(before);
		expect(live.closed).toBe(false);
		expect(engine.call()?.channel).toBe('B');
	});

	it('CC6: the new microphone follows the own mute when it was pressed while the prompt was open', async () => {
		const { engine, chat } = setup();
		await engine.join('A', opts);
		const answers: (() => void)[] = [];
		const mics: ReturnType<typeof track>[] = [];
		vi.stubGlobal('navigator', {
			mediaDevices: {
				getUserMedia: vi.fn(() => new Promise<FakeStream>((resolve) => {
					const m = track('audio');
					mics.push(m);
					answers.push(() => resolve(new FakeStream([m])));
				}))
			}
		});
		const changing = engine.setDevice('mic', 'other');
		await vi.waitFor(() => expect(answers).toHaveLength(1));
		await engine.setSelf('A', true, false);
		answers[0]();
		await changing;
		expect(chat.setVoiceSelf).toHaveBeenCalled();
		expect(mics[0].enabled).toBe(false);
	});

	it('CC6: a microphone that opens after the call ended is stopped', async () => {
		const { engine } = setup();
		await engine.join('A', opts);
		const answers: (() => void)[] = [];
		const mics: ReturnType<typeof track>[] = [];
		vi.stubGlobal('navigator', {
			mediaDevices: {
				getUserMedia: vi.fn(() => new Promise<FakeStream>((resolve) => {
					const m = track('audio');
					mics.push(m);
					answers.push(() => resolve(new FakeStream([m])));
				}))
			}
		});
		const changing = engine.setDevice('mic', 'other');
		await vi.waitFor(() => expect(answers).toHaveLength(1));
		await engine.leave();
		answers[0]();
		await changing;
		expect(mics[0].stopped).toBe(true);
	});

	it('a microphone that cannot be put into the call is stopped, the old one goes on', async () => {
		const { engine } = setup();
		await engine.join('A', opts);
		const next = track('audio');
		vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => new FakeStream([next])) } });
		medias.at(-1)!.replaceMic = async () => {
			throw new Error('InvalidStateError');
		};
		await expect(engine.setDevice('mic', 'other')).rejects.toThrow();
		expect(next.stopped).toBe(true);
	});
});

describe('WasmVoiceEngine at Leave, before anything is waited for (UX 4a, S6 and S7)', () => {
	it('stops the microphone and camera and silences the connection while a join is still pending', async () => {
		const { engine, chat, cams } = setup();
		await engine.join('A', opts);
		await engine.setCamera(true);
		const mic = engine['mic'] as unknown as ReturnType<typeof track>;
		let finish!: () => void;
		engine['pendingJoin'] = new Promise<void>((r) => (finish = r));
		const leaving = engine.leave();
		expect([mic.stopped, cams[0].stopped, medias[0].quieted]).toEqual([true, true, true]);
		expect(chat.leaveVoice).not.toHaveBeenCalled();
		finish();
		await leaving;
		expect(chat.leaveVoice).toHaveBeenCalledWith('A');
		expect(medias.every((m) => m.closed)).toBe(true);
	});
});
