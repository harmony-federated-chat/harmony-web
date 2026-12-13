// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** `VoiceEngine` over the client library (`WasmVoice`, harmony-wasm `voice.rs`) and the browser's
 * WebRTC: the microphone, the `BrowserMedia` around the peer connection, the SFrame worker.
 * The room state (who is in, who speaks) is the client library's cache; this class only
 * says when it changed. */

import { BrowserMedia, type Remote } from './browser-media';
import { encodedTransformSupported } from './sframe';
import type { JoinOptions, MediaStatus, RoomState, VoiceEngine, VoiceTile } from './types';
import type { VoiceWireEvent, WasmVoice } from './wire';

const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/** Why the microphone could not be opened, in words for the user. */
export function micError(e: unknown): Error {
	const name = e instanceof DOMException ? e.name : '';
	if (name === 'NotAllowedError' || name === 'SecurityError') return new Error('Microphone access was refused.');
	if (name === 'NotFoundError' || name === 'OverconstrainedError') return new Error('No microphone was found.');
	return e instanceof Error ? e : new Error(String(e));
}

export class WasmVoiceEngine implements VoiceEngine {
	private listeners = new Set<() => void>();
	private media?: BrowserMedia;
	private mic?: MediaStreamTrack;
	private channel: string | null = null;
	private remotes = new Map<string, Remote>();

	constructor(private chat: WasmVoice) {
		// For the e2e test and for debugging a call: the counters of the media transform.
		if (typeof window !== 'undefined') (window as unknown as { __harmonyVoice: unknown }).__harmonyVoice = { stats: () => this.stats() };
	}

	/** An event of the client library's `onEvent` (`voice*`). */
	handle(e: VoiceWireEvent) {
		if (e.type === 'voiceTracks' && this.media && this.channel) this.media.setTracks(this.chat.voiceTracks(this.channel));
		if (e.type === 'voiceDisconnected' && !e.to_channel_id && e.channel_id === this.channel) this.cleanup();
		this.fire();
	}

	private fire() {
		for (const l of this.listeners) l();
	}

	onChange(l: () => void) {
		this.listeners.add(l);
		return () => this.listeners.delete(l);
	}

	async available(channel: string) {
		return encodedTransformSupported() && (await this.chat.voiceAvailable(channel));
	}

	async join(channel: string, opts: JoinOptions) {
		if (!encodedTransformSupported()) throw new Error('This browser cannot encrypt calls (it has no encoded media transforms), so it cannot join voice.');
		let stream: MediaStream;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO });
		} catch (e) {
			throw micError(e);
		}
		this.mic = stream.getAudioTracks()[0];
		this.mic.enabled = !(opts.selfMute || opts.selfDeaf);
		this.channel = channel;
		try {
			await this.chat.joinVoice(channel, { self_mute: opts.selfMute, self_deaf: opts.selfDeaf, ring: false }, (join) => {
				this.media?.close();
				this.remotes.clear();
				const m = new BrowserMedia(
					join.ice_servers,
					{
						negotiationNeeded: () => void this.chat.voiceNegotiationNeeded(this.channel ?? channel),
						state: (s) => {
							void this.chat.voiceMediaState(this.channel ?? channel, s);
							this.fire();
						},
						candidate: (c, mid) => this.chat.voiceLocalCandidate(this.channel ?? channel, c, mid),
						remote: (r) => {
							this.remotes.set(r.mid, r);
							this.fire();
						},
						keys: () => this.fire(),
						catchUp: () => void this.chat.voiceMediaCatchUp(this.channel ?? channel).catch(() => {})
					},
					this.mic ?? null
				);
				m.setDeafened(opts.selfDeaf);
				this.media = m;
				return m;
			});
		} catch (e) {
			this.cleanup();
			throw e;
		}
		this.media?.setTracks(this.chat.voiceTracks(channel));
		this.fire();
	}

	async leave() {
		const channel = this.channel;
		this.cleanup();
		if (channel) await this.chat.leaveVoice(channel);
		this.fire();
	}

	private cleanup() {
		this.mic?.stop();
		this.mic = undefined;
		this.media?.close();
		this.media = undefined;
		this.remotes.clear();
		this.channel = null;
	}

	async setSelf(channel: string, mute: boolean, deaf: boolean) {
		await this.chat.setVoiceSelf(channel, mute, deaf);
		if (this.mic) this.mic.enabled = !(mute || deaf);
		this.media?.setDeafened(deaf);
	}

	async setCamera(_on: boolean) {
		throw new Error('The camera is not available yet.');
	}

	async setScreen(_on: boolean) {
		throw new Error('Screen sharing is not available yet.');
	}

	room(channel: string): RoomState[] {
		return this.chat.voiceRoom(channel);
	}

	busyRooms(): string[] {
		return this.chat.voiceBusyRooms().map((r) => r.channel_id);
	}

	speaking(channel: string): string[] {
		return this.chat.voiceSpeaking(channel)?.speaking ?? [];
	}

	own(): RoomState | null {
		return this.chat.voiceOwn();
	}

	status(): MediaStatus {
		return { state: this.media?.pc.connectionState ?? 'new', keysReady: this.media?.sframe.keysReady ?? false };
	}

	tiles(): VoiceTile[] {
		return [];
	}

	/** For the e2e test: the SFrame worker's counters and the audio level that arrived. */
	async stats(): Promise<Record<string, number>> {
		const out: Record<string, number> = { inboundAudioEnergy: 0 };
		if (!this.media) return out;
		Object.assign(out, await this.media.sframe.stats());
		(await this.media.pc.getStats()).forEach((s) => {
			if (s.type === 'inbound-rtp' && s.kind === 'audio') out.inboundAudioEnergy += Number(s.totalAudioEnergy ?? 0);
		});
		return out;
	}
}
