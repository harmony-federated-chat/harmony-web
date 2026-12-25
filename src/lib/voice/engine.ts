// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** `VoiceEngine` over the client library (`WasmVoice`, harmony-wasm `voice.rs`) and the browser's
 * WebRTC: the microphone, the `BrowserMedia` around the peer connection, the SFrame worker.
 * The room state (who is in, who speaks) is the client library's cache; this class only
 * says when it changed. */

import { SpeakingMeter, callEventOf, parseChosenDevices } from '../logic/voice';
import { BrowserMedia, SIMULCAST, type Remote } from './browser-media';
import { encodedTransformSupported } from './sframe';
import { endsOurCall } from './disconnect';
import type { CallEvent, CallInfo, Devices, EngineCall, JoinOptions, MediaStatus, RoomState, VoiceEngine, VoiceTile } from './types';
import type { VoiceWireEvent, WasmVoice } from './wire';

const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
/** A camera at 720p, 30 fps; a smaller one sends two layers (§4.5). */
const CAMERA = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };

/** Why a camera could not be opened, in words for the user. */
function cameraError(e: unknown): Error {
	const name = e instanceof DOMException ? e.name : '';
	if (name === 'NotAllowedError' || name === 'SecurityError') return new Error('Camera access was refused.');
	if (name === 'NotFoundError' || name === 'OverconstrainedError') return new Error('No camera was found.');
	return e instanceof Error ? e : new Error(String(e));
}

/** A screen at 1080p, 30 fps (60 when the machine can); `contentHint: detail` keeps text sharp. */
const SCREEN = { width: { max: 1920 }, height: { max: 1080 }, frameRate: { ideal: 30, max: 60 } };

const DEVICES_KEY = 'harmony.voice.devices';

/** The microphone's level is read this often for the own speaking indicator (§2.6). */
const LEVEL_MS = 80;

/** A picture this device sends: its track, the transceiver that carries it, a stream to show it. */
interface Source {
	track: MediaStreamTrack;
	stream: MediaStream;
	transceiver: RTCRtpTransceiver | null;
}

/** The simulcast layers of a camera: `q`, `h` and `f` from 360 pixels high up, else `q`, `h` (§4.5). */
function cameraLayers(track: MediaStreamTrack): RTCRtpEncodingParameters[] {
	const small = (track.getSettings().height ?? 720) <= 360;
	return small ? [{ rid: 'q', scaleResolutionDownBy: 2, maxBitrate: 150_000 }, { rid: 'h', maxBitrate: 500_000 }] : SIMULCAST;
}

/** Why the microphone could not be opened, in words for the user. */
export function micError(e: unknown): Error {
	const name = e instanceof DOMException ? e.name : '';
	if (name === 'NotAllowedError' || name === 'SecurityError') return new Error('Microphone access was refused.');
	if (name === 'NotFoundError' || name === 'OverconstrainedError') return new Error('No microphone was found.');
	return e instanceof Error ? e : new Error(String(e));
}

/** How long the media of a call that is left stays open for the host's answer (ms). */
const LEAVE_MS = 2000;

export class WasmVoiceEngine implements VoiceEngine {
	private listeners = new Set<() => void>();
	private media?: BrowserMedia;
	private mic?: MediaStreamTrack;
	private channel: string | null = null;
	/** The host's id of this page's connection in the call, and whether the join is under way. */
	private connection: string | null = null;
	/** The join under way (core's `joinVoice`), so a leave or another join waits for it. */
	private pendingJoin: Promise<unknown> | null = null;
	/** Bumped by every join and leave: a join whose microphone prompt closes after that is stale. */
	private joinGen = 0;
	/** Counts the joins only (a leave does not): a media callback of an older join is refused. */
	private joinStarts = 0;
	/** The user's own mute and deafen as applied to the microphone and speakers. Only the user
	 * changes them (a join, `setSelf`), never a state the host reports: a rejoin or a move must
	 * not turn a muted microphone on. */
	private selfMute = false;
	private selfDeaf = false;
	/** Counts `setSelf` calls: only the newest one's answer is applied. */
	private selfSeq = 0;
	/** A camera or screen prompt is open (a second click does nothing meanwhile). */
	private asking = { camera: false, screen: false };
	private remotes = new Map<string, Remote>();
	private cam?: Source;
	/** The chosen devices (empty: the browser's default). */
	private chosen = parseChosenDevices(typeof localStorage === 'undefined' ? null : localStorage.getItem(DEVICES_KEY));
	/** The own speaking indicator: a meter on the microphone's level. */
	private level?: { ctx: AudioContext; timer: ReturnType<typeof setInterval> };
	private talking = false;
	/** Tracks whose media failed the source check (mids). */
	private badMids: string[] = [];
	private scr?: { video: Source; audio: Source | null };

	constructor(private chat: WasmVoice) {
		// For the e2e test and for debugging a call: the counters of the media transform.
		if (typeof window !== 'undefined') (window as unknown as { __harmonyVoice: unknown }).__harmonyVoice = {
				stats: () => this.stats(),
				debug: () => this.debug(),
				tracks: () => (this.channel ? this.chat.voiceTracks(this.channel) : []),
				pc: () => this.media?.pc ?? null
			};
	}

	/** An event of the client library's `onEvent` (`voice*`). */
	handle(e: VoiceWireEvent) {
		if (e.type === 'voiceTracks' && this.media && this.channel) this.media.setTracks(this.chat.voiceTracks(this.channel));
		if (e.type === 'voiceSignalError') console.warn('voice signalling error', e.command, e.code, e.reason);
		// Core says the call is over (it gave up, also after a move whose join failed) once it has no call.
		if (e.type === 'voiceDisconnected' && (endsOurCall(e, { channel: this.channel, connection: this.connection }) || this.gaveUp())) this.cleanup();
		const call = callEventOf(e, () => this.dmCalls());
		if (call) for (const l of this.callListeners) l(call);
		this.fire();
	}

	private callListeners = new Set<(e: CallEvent) => void>();

	onCall(l: (e: CallEvent) => void) {
		this.callListeners.add(l);
		return () => this.callListeners.delete(l);
	}

	dmCalls(): CallInfo[] {
		return this.chat.voiceCalls() as unknown as CallInfo[];
	}

	async decline(channel: string) {
		await this.chat.declineCall(channel);
	}

	async records(channel: string, after?: string) {
		const page = await this.chat.listCalls(channel, after ?? null, null);
		return { items: page.items as unknown as CallInfo[], next: page.next };
	}

	private fire() {
		for (const l of this.listeners) l();
	}

	onChange(l: () => void) {
		this.listeners.add(l);
		return () => this.listeners.delete(l);
	}

	unsupported(): string | null {
		return encodedTransformSupported() ? null : 'This browser cannot encrypt calls (it has no encoded media transforms), so voice is not available in it. Use a current Chrome, Edge, Firefox or Safari.';
	}

	async available(channel: string) {
		return encodedTransformSupported() && (await this.chat.voiceAvailable(channel));
	}

	async join(channel: string, opts: JoinOptions) {
		if (!encodedTransformSupported()) throw new Error(this.unsupported() ?? 'Voice is not available.');
		// Another join is still under way (the user switched rooms): let it settle, then leave it.
		// The number is taken before any wait and checked after it: the last join asked for wins.
		const gen = ++this.joinGen;
		const start = ++this.joinStarts;
		if (this.pendingJoin) {
			await this.leaveCall();
			if (gen !== this.joinGen) return;
		}
		let stream: MediaStream;
		try {
			stream = await this.openMic();
		} catch (e) {
			// Left, or another room chosen, while the prompt was open: nothing to report.
			if (gen !== this.joinGen) return;
			throw micError(e);
		}
		if (gen !== this.joinGen) {
			for (const t of stream.getTracks()) t.stop();
			return;
		}
		// A microphone of an earlier join is never left running.
		this.mic?.stop();
		this.mic = stream.getAudioTracks()[0];
		this.watchLevel(this.mic);
		this.selfMute = opts.selfMute;
		this.selfDeaf = opts.selfDeaf;
		this.mic.enabled = !(this.selfMute || this.selfDeaf);
		this.channel = channel;
		this.connection = null;
		const joining = this.chat.joinVoice(channel, { self_mute: opts.selfMute, self_deaf: opts.selfDeaf, ring: opts.ring ?? false }, (join) => {
			// A join that is no longer the newest one (a newer join came) makes no media.
			if (start !== this.joinStarts) throw new Error('superseded by a newer join');
			// Core calls this again after a loss or a moderator move, with the room it is in now.
			this.channel = join.state.channel_id;
			this.connection = join.state.connection_id;
			// Core joined with the user's current mute and deafen. The microphone follows the user's own
			// choice, never what the host reports.
			if (this.mic) this.mic.enabled = !(this.selfMute || this.selfDeaf);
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
					catchUp: () => void this.chat.voiceMediaCatchUp(this.channel ?? channel).catch(() => {}),
					unverified: (mids) => {
						this.badMids = mids;
						this.fire();
					}
				},
				this.mic ?? null
			);
			m.setDeafened(this.selfDeaf);
			if (this.chosen.speaker) void m.setSink(this.chosen.speaker);
			this.media = m;
			// A new connection after a move or a loss: the pictures go on.
			if (this.cam) this.cam.transceiver = m.addSender(this.cam.track, 'camera', cameraLayers(this.cam.track));
			if (this.scr) {
				this.scr.video.transceiver = this.addScreen(m, this.scr.video.track);
				if (this.scr.audio) this.scr.audio.transceiver = m.addSender(this.scr.audio.track, 'screen_audio');
			}
			return m;
		});
		this.pendingJoin = joining;
		try {
			await joining;
		} catch (e) {
			this.cleanup();
			throw e;
		} finally {
			this.pendingJoin = null;
		}
		this.media?.setTracks(this.chat.voiceTracks(this.channel ?? channel));
		this.fire();
	}

	/** The microphone: the remembered choice, or the default when that device is gone. */
	private async openMic(): Promise<MediaStream> {
		const id = this.chosen.mic;
		if (!id) return navigator.mediaDevices.getUserMedia({ audio: AUDIO });
		try {
			return await navigator.mediaDevices.getUserMedia({ audio: { ...AUDIO, deviceId: { exact: id } } });
		} catch (e) {
			if (!(e instanceof DOMException && e.name === 'OverconstrainedError')) throw e;
			return navigator.mediaDevices.getUserMedia({ audio: AUDIO });
		}
	}

	/** The camera: the remembered choice, or the default when that device is gone. */
	private async openCamera(): Promise<MediaStream> {
		const id = this.chosen.camera;
		if (!id) return navigator.mediaDevices.getUserMedia({ video: CAMERA });
		try {
			return await navigator.mediaDevices.getUserMedia({ video: { ...CAMERA, deviceId: { exact: id } } });
		} catch (e) {
			if (!(e instanceof DOMException && e.name === 'OverconstrainedError')) throw e;
			return navigator.mediaDevices.getUserMedia({ video: CAMERA });
		}
	}

	/** Reads the microphone's level for the own indicator, without sending it anywhere. */
	private watchLevel(track: MediaStreamTrack) {
		this.stopLevel();
		if (typeof AudioContext === 'undefined') return;
		const ctx = new AudioContext();
		const analyser = ctx.createAnalyser();
		analyser.fftSize = 512;
		ctx.createMediaStreamSource(new MediaStream([track])).connect(analyser);
		const buf = new Float32Array(analyser.fftSize);
		const meter = new SpeakingMeter();
		const timer = setInterval(() => {
			analyser.getFloatTimeDomainData(buf);
			let sum = 0;
			for (const v of buf) sum += v * v;
			const on = track.enabled && meter.push(Math.sqrt(sum / buf.length), Date.now());
			if (on !== this.talking) {
				this.talking = on;
				this.fire();
			}
		}, LEVEL_MS);
		this.level = { ctx, timer };
	}

	private stopLevel() {
		if (!this.level) return;
		clearInterval(this.level.timer);
		void this.level.ctx.close().catch(() => {});
		this.level = undefined;
		this.talking = false;
	}

	/** The client library has no call any more, and none is being joined: the call is over. */
	private gaveUp(): boolean {
		return !!this.channel && !this.pendingJoin && !this.chat.voiceCall();
	}

	async leave() {
		this.joinGen++;
		await this.leaveCall();
	}

	/** Leaves without taking a new join number (a join under way waits here for the join before it). */
	private async leaveCall() {
		// Nobody hears the user once Leave is pressed, even while the join under way settles and core
		// may still make media (the callback follows these flags). The next join sets its own.
		this.selfMute = true;
		this.applySelf();
		// Nothing is captured or played from here on either, before anything is waited for.
		this.stopCapture();
		this.media?.quiet();
		await this.pendingJoin?.catch(() => {});
		// During a move core's call names the room moved to, which may not have made its media yet.
		const channel = this.chat.voiceCall()?.channel_id ?? this.channel;
		// The host takes a connection that closes for a lost one, and the client library closes the
		// media before it says it leaves: the connection is held until the host has heard. Nothing is
		// captured meanwhile, and a host that does not answer does not keep it open.
		let release = this.media?.hold();
		this.media = undefined;
		this.cleanup();
		const close = () => {
			release?.();
			release = undefined;
		};
		const late = setTimeout(close, LEAVE_MS);
		try {
			if (channel) await this.chat.leaveVoice(channel);
		} finally {
			clearTimeout(late);
			close();
		}
		this.fire();
	}

	private stopCapture() {
		this.stopLevel();
		this.mic?.stop();
		this.mic = undefined;
		this.cam?.track.stop();
		this.cam = undefined;
		this.scr?.video.track.stop();
		this.scr?.audio?.track.stop();
		this.scr = undefined;
	}

	private cleanup() {
		this.stopCapture();
		this.badMids = [];
		this.media?.close();
		this.media = undefined;
		this.remotes.clear();
		this.channel = null;
		this.connection = null;
	}

	async setSelf(channel: string, mute: boolean, deaf: boolean) {
		const seq = ++this.selfSeq;
		// Muting and deafening take effect at once; undoing them waits for the host's answer, and a
		// request that fails leaves the microphone off.
		this.selfMute ||= mute;
		this.selfDeaf ||= deaf;
		this.applySelf();
		try {
			await this.chat.setVoiceSelf(channel, mute, deaf);
		} finally {
			this.fire();
		}
		if (seq !== this.selfSeq) return;
		this.selfMute = mute;
		this.selfDeaf = deaf;
		this.applySelf();
		this.fire();
	}

	private applySelf() {
		if (this.mic) this.mic.enabled = !(this.selfMute || this.selfDeaf);
		this.media?.setDeafened(this.selfDeaf);
	}

	async setCamera(on: boolean) {
		const media = this.media;
		if (!media) return;
		if (!on) {
			const c = this.cam;
			this.cam = undefined;
			if (c?.transceiver) media.removeSender(c.transceiver);
			c?.track.stop();
			this.fire();
			return;
		}
		if (this.cam || this.asking.camera) return;
		this.asking.camera = true;
		let stream: MediaStream;
		try {
			stream = await this.openCamera();
		} catch (e) {
			throw cameraError(e);
		} finally {
			this.asking.camera = false;
		}
		const track = stream.getVideoTracks()[0];
		// The call ended or was rebuilt while the prompt was open: this picture has nowhere to go.
		if (this.media !== media) {
			for (const t of stream.getTracks()) t.stop();
			return;
		}
		// The camera was stopped by the system (unplugged): the picture goes.
		track.onended = () => void this.setCamera(false);
		this.cam = { track, stream: new MediaStream([track]), transceiver: media.addSender(track, 'camera', cameraLayers(track)) };
		this.fire();
	}

	/** The screen's picture: one layer at up to 6 Mbit/s, losing frames before sharpness (§4.5). */
	private addScreen(m: BrowserMedia, track: MediaStreamTrack): RTCRtpTransceiver {
		const t = m.addSender(track, 'screen', [{ rid: 'h', scaleResolutionDownBy: 2, maxBitrate: 1_500_000 }, { rid: 'f', maxBitrate: 6_000_000 }]);
		const params = t.sender.getParameters() as RTCRtpSendParameters & { degradationPreference?: string };
		params.degradationPreference = 'maintain-resolution';
		void t.sender.setParameters(params).catch(() => {});
		return t;
	}

	async setScreen(on: boolean) {
		const media = this.media;
		if (!media) return;
		if (!on) {
			const s = this.scr;
			this.scr = undefined;
			for (const x of [s?.video, s?.audio ?? undefined]) {
				if (x?.transceiver) media.removeSender(x.transceiver);
				x?.track.stop();
			}
			this.fire();
			return;
		}
		if (this.scr || this.asking.screen) return;
		this.asking.screen = true;
		let stream: MediaStream;
		try {
			stream = await navigator.mediaDevices.getDisplayMedia({ video: SCREEN, audio: true });
		} catch (e) {
			// The picker was closed: nothing to say.
			if (e instanceof DOMException && e.name === 'NotAllowedError') return;
			throw e instanceof Error ? e : new Error(String(e));
		} finally {
			this.asking.screen = false;
		}
		if (this.media !== media) {
			for (const t of stream.getTracks()) t.stop();
			return;
		}
		const video = stream.getVideoTracks()[0];
		video.contentHint = 'detail';
		// The browser's own "stop sharing" button.
		video.onended = () => void this.setScreen(false);
		const audio = stream.getAudioTracks()[0];
		this.scr = {
			video: { track: video, stream: new MediaStream([video]), transceiver: this.addScreen(media, video) },
			// Tab or system audio, where the browser offers it.
			audio: audio ? { track: audio, stream: new MediaStream([audio]), transceiver: media.addSender(audio, 'screen_audio') } : null
		};
		this.fire();
	}

	async moderate(channel: string, fid: string, patch: { server_mute?: boolean; server_deaf?: boolean }) {
		await this.chat.moderateVoice(channel, fid, patch);
	}

	async move(channel: string, fid: string, to: string) {
		await this.chat.moveVoiceMember(channel, fid, to);
	}

	async disconnect(channel: string, fid: string) {
		await this.chat.disconnectVoiceMember(channel, fid);
	}

	async devices(): Promise<Devices> {
		const all = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
		const pick = (kind: MediaDeviceKind) => all.filter((d) => d.kind === kind && d.deviceId).map((d, i) => ({ id: d.deviceId, label: d.label || `${kind === 'audioinput' ? 'Microphone' : kind === 'videoinput' ? 'Camera' : 'Speaker'} ${i + 1}` }));
		return { mics: pick('audioinput'), cameras: pick('videoinput'), speakers: pick('audiooutput'), ...this.chosen };
	}

	/** Switches a device: the microphone's track is replaced in its sender, the camera is
	 * restarted, the speaker is the sink of the remote audio. */
	async setDevice(kind: 'mic' | 'camera' | 'speaker', id: string) {
		this.chosen[kind] = id;
		try {
			localStorage.setItem(DEVICES_KEY, JSON.stringify(this.chosen));
		} catch {
			// storage is off: the choice lasts for this page only
		}
		if (kind === 'speaker') {
			await this.media?.setSink(id);
		} else if (kind === 'mic' && this.mic && this.media) {
			const media = this.media;
			const old = this.mic;
			let stream: MediaStream;
			try {
				stream = await this.openMic();
			} catch (e) {
				throw micError(e);
			}
			const next = stream.getAudioTracks()[0];
			// The call ended or was replaced while the prompt was open: nothing is left to use it.
			if (this.media !== media || this.mic !== old) {
				next.stop();
				return;
			}
			next.enabled = !(this.selfMute || this.selfDeaf);
			try {
				await media.replaceMic(next);
			} catch (e) {
				// The old microphone goes on; the new one must not keep recording.
				next.stop();
				throw e;
			}
			if (this.media !== media || this.mic !== old) {
				next.stop();
				return;
			}
			old.stop();
			this.mic = next;
			this.watchLevel(next);
		} else if (kind === 'camera' && this.cam) {
			await this.setCamera(false);
			await this.setCamera(true);
		}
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

	localSpeaking(): boolean {
		return this.talking;
	}

	/** The connections whose media failed the source check (§6.5). */
	unverified(): string[] {
		if (!this.channel || this.badMids.length === 0) return [];
		const bad = new Set(this.badMids);
		return this.chat
			.voiceTracks(this.channel)
			.filter((t) => bad.has(t.mid))
			.map((t) => t.source);
	}

	own(): RoomState | null {
		return this.chat.voiceOwn();
	}

	call(): EngineCall | null {
		const c = this.chat.voiceCall();
		return c ? { channel: c.channel_id, reconnecting: c.reconnecting, selfMute: this.selfMute, selfDeaf: this.selfDeaf } : null;
	}

	status(): MediaStatus {
		return { state: this.media?.pc.connectionState ?? 'new', keysReady: this.media?.sframe.keysReady ?? false };
	}

	tiles(): VoiceTile[] {
		const own = this.chat.voiceOwn();
		const out: VoiceTile[] = [];
		if (own && this.cam) out.push({ id: 'local-camera', fid: own.fid, kind: 'camera', connectionId: own.connection_id, local: true, stream: this.cam.stream });
		if (own && this.scr) out.push({ id: 'local-screen', fid: own.fid, kind: 'screen', connectionId: own.connection_id, local: true, stream: this.scr.video.stream });
		if (!this.channel) return out;
		const infos = new Map(this.chat.voiceTracks(this.channel).map((t) => [t.mid, t]));
		for (const r of this.remotes.values()) {
			const info = infos.get(r.mid);
			if (r.kind !== 'video' || !info || (info.track !== 'camera' && info.track !== 'screen')) continue;
			out.push({ id: r.mid, fid: info.fid, kind: info.track, connectionId: info.source, local: false, stream: r.stream });
		}
		return out;
	}

	active(channel: string): string | null {
		return this.chat.voiceSpeaking(channel)?.active ?? null;
	}

	subscribe(choices: { mid: string; layer: string }[]) {
		if (this.channel) this.chat.voiceSubscribe(this.channel, choices);
	}

	/** For the e2e test, when a join is slow: where the connection is (transport, ICE, keys). */
	debug(): Record<string, unknown> {
		const pc = this.media?.pc;
		return { channel: this.channel, connection: pc?.connectionState, ice: pc?.iceConnectionState, gathering: pc?.iceGatheringState, signaling: pc?.signalingState, keysReady: this.media?.sframe.keysReady, tracks: this.channel ? this.chat.voiceTracks(this.channel).length : 0 };
	}

	/** For the e2e test: the SFrame worker's counters and the audio level that arrived. */
	async stats(): Promise<Record<string, number>> {
		const out: Record<string, number> = { inboundAudioEnergy: 0, inboundAudioStreams: 0, inboundVideoFrames: 0, inboundVideoWidth: 0 };
		if (!this.media) return out;
		Object.assign(out, await this.media.sframe.stats());
		(await this.media.pc.getStats()).forEach((s) => {
			if (s.type === 'inbound-rtp' && s.kind === 'audio') {
				out.inboundAudioEnergy += Number(s.totalAudioEnergy ?? 0);
				if (Number(s.packetsReceived ?? 0) > 0) out.inboundAudioStreams = (out.inboundAudioStreams ?? 0) + 1;
			}
			if (s.type === 'outbound-rtp' && s.kind === 'video') out.outboundVideoFrames = (out.outboundVideoFrames ?? 0) + Number(s.framesEncoded ?? 0);
			if (s.type === 'inbound-rtp' && s.kind === 'video') {
				out.inboundVideoFrames = (out.inboundVideoFrames ?? 0) + Number(s.framesDecoded ?? 0);
				out.inboundVideoWidth = Math.max(out.inboundVideoWidth ?? 0, Number(s.frameWidth ?? 0));
			}
		});
		return out;
	}
}
