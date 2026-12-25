// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The page's voice state over the REAL engine class (V1t4a, CC2): the two join counters tested apart hid a
// double click on another room while a join was under way.

import { describe, expect, it, vi } from 'vitest';

const { FakeMedia } = vi.hoisted(() => {
	class FakeMedia {
		closed = false;
		pc = {};
		sframe = {};
		hold() {
			return () => this.close();
		}
		close() {
			this.closed = true;
		}
		setDeafened() {}
		async setSink() {}
		setTracks() {}
		addSender() {
			return {};
		}
		removeSender() {}
	}
	return { FakeMedia };
});
vi.mock('../voice/browser-media', () => ({ BrowserMedia: FakeMedia, SIMULCAST: [] }));
vi.mock('../voice/sframe', () => ({ encodedTransformSupported: () => true }));

import { WasmVoiceEngine } from '../voice/engine';
import { VoiceUi } from './voice.svelte';

const track = () => {
	const t = { kind: 'audio', enabled: true, stopped: false, stop: () => (t.stopped = true), getSettings: () => ({}), onended: null as unknown };
	return t;
};

function setup(order: 'first' | 'second' = 'first') {
	let leaves = 0;
	const mics: ReturnType<typeof track>[] = [];
	vi.stubGlobal('navigator', {
		mediaDevices: {
			getUserMedia: vi.fn(async () => {
				const t = track();
				mics.push(t);
				return { getAudioTracks: () => [t], getVideoTracks: () => [], getTracks: () => [t] };
			})
		}
	});
	let release!: () => void;
	const held = new Promise<void>((r) => (release = r));
	const state = { own: null as null | Record<string, unknown>, call: null as null | { channel_id: string; reconnecting: boolean } };
	const chat = {
		voiceCall: vi.fn(() => state.call),
		voiceOwn: vi.fn(() => state.own),
		voiceRoom: vi.fn(() => []),
		voiceSpeaking: vi.fn(() => []),
		voiceBusyRooms: vi.fn(() => []),
		voiceCalls: vi.fn(() => []),
		voiceTracks: vi.fn(() => []),
		joinVoice: vi.fn(async (channel: string, _o: unknown, make: (j: unknown) => unknown) => {
			const j = { state: { channel_id: channel, connection_id: 'conn-' + channel, self_mute: false, self_deaf: false }, participants: [], ice_servers: [], expires_at: 0, call: null };
			// Core's join of A is slow: it answers only once the page has moved on.
			if (channel === 'A') await held;
			state.call = { channel_id: channel, reconnecting: false };
			state.own = { ...j.state, fid: 'me@x', camera: false, screen: false };
			try {
				await make(j);
			} catch (e) {
				// Core gives the connection back when the media cannot be made.
				state.call = null;
				state.own = null;
				throw e;
			}
			return j;
		}),
		leaveVoice: vi.fn(async (channel: string) => {
			// Which of the two leaves of a double click ends first is not fixed: the test picks.
			const n = ++leaves;
			await new Promise<void>((r) => setTimeout(r, order === 'first' ? (n === 1 ? 0 : 20) : n === 1 ? 20 : 0));
			// The host ends a connection by room.
			if (state.call?.channel_id === channel) {
				state.call = null;
				state.own = null;
			}
		}),
		voiceNegotiationNeeded: vi.fn(async () => {}),
		voiceMediaState: vi.fn(async () => {}),
		voiceSubscribe: vi.fn(),
		setVoiceSelf: vi.fn(async () => ({}))
	};
	const engine = new WasmVoiceEngine(chat as never);
	const ui = new VoiceUi(() => engine, (f) => f, () => 'me@x');
	return { chat, engine, ui, mics, release };
}

describe('VoiceUi over the engine (V1t4a, CC2)', () => {
	it.each(['first', 'second'] as const)('a double click on another room while a join is under way ends in that room, with a panel (leave %s ends first)', async (order) => {
		const { chat, engine, ui, mics, release } = setup(order);
		const a = ui.join('A');
		await vi.waitFor(() => expect(chat.joinVoice).toHaveBeenCalledTimes(1));
		const b1 = ui.join('B');
		const b2 = ui.join('B');
		release();
		await Promise.all([a, b1, b2]);
		expect(ui.current?.channel).toBe('B');
		expect(engine.call()?.channel).toBe('B');
		expect(chat.joinVoice.mock.calls.filter((c) => c[0] === 'B')).toHaveLength(1);
		// One live microphone, the others stopped.
		expect(mics.filter((m) => !m.stopped)).toHaveLength(1);
		await ui.leave();
		expect(mics.every((m) => m.stopped)).toBe(true);
	});

	it('the last room clicked wins (A, B, C)', async () => {
		const { chat, ui, release } = setup();
		const a = ui.join('A');
		await vi.waitFor(() => expect(chat.joinVoice).toHaveBeenCalledTimes(1));
		const b = ui.join('B');
		const c = ui.join('C');
		release();
		await Promise.all([a, b, c]);
		expect(ui.current?.channel).toBe('C');
	});
});
