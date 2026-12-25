// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The page's `PeerMedia` (harmony-wasm `voice.rs`) over an `RTCPeerConnection`. Core drives the
 * signalling and calls these one SDP operation at a time; this class keeps the connection, adds
 * the senders (microphone, later camera and screen), puts every sender and receiver through the
 * SFrame worker, and plays what arrives. Codecs: Opus and VP8 only (harmony-voice §4.3). */

import { dropExtensions } from './sdp';
import { scriptTransform, SframeWorker } from './sframe';
import type { PeerMedia, VoiceIceServer, VoiceKeyUpdate, VoiceTrack, VoiceTrackKind } from './wire';

export interface Remote {
	mid: string;
	kind: 'audio' | 'video';
	track: MediaStreamTrack;
	stream: MediaStream;
}

export interface MediaHooks {
	negotiationNeeded(): void;
	state(state: RTCPeerConnectionState): void;
	candidate(candidate: string | null, sdpMid: string | null): void;
	/** A remote track arrived (its mid is set). */
	remote(r: Remote): void;
	keys(): void;
	catchUp(): void;
	/** Tracks (mids) whose frames repeatedly failed the source check (§6.5). */
	unverified(mids: string[]): void;
}

/** Keeps only the codecs of `mime` (and nothing else) in a transceiver's preferences. */
function only(t: RTCRtpTransceiver, kind: 'audio' | 'video', mime: string) {
	const caps = RTCRtpReceiver.getCapabilities(kind)?.codecs ?? [];
	const keep = caps.filter((c) => c.mimeType.toLowerCase() === mime);
	if (keep.length > 0 && 'setCodecPreferences' in t) t.setCodecPreferences(keep);
}

export const SIMULCAST: RTCRtpEncodingParameters[] = [
	{ rid: 'q', scaleResolutionDownBy: 4, maxBitrate: 150_000 },
	{ rid: 'h', scaleResolutionDownBy: 2, maxBitrate: 500_000 },
	{ rid: 'f', maxBitrate: 2_500_000 }
];

export class BrowserMedia implements PeerMedia {
	readonly pc: RTCPeerConnection;
	readonly sframe: SframeWorker;
	private kinds = new Map<RTCRtpTransceiver, VoiceTrackKind>();
	private audioEls = new Map<string, HTMLAudioElement>();
	/** Remote audio is silenced while deafened. */
	deafened = false;
	/** Where remote audio plays (a device id), when chosen. */
	sinkId = '';

	constructor(
		iceServers: VoiceIceServer[],
		private hooks: MediaHooks,
		mic: MediaStreamTrack | null
	) {
		const config: RTCConfiguration & { encodedInsertableStreams?: boolean } = { iceServers };
		if (!scriptTransform()) config.encodedInsertableStreams = true;
		this.pc = new RTCPeerConnection(config);
		this.sframe = new SframeWorker(
			() => void (this.quieted || hooks.catchUp()),
			() => void (this.quieted || hooks.keys()),
			(mids) => void (this.quieted || hooks.unverified(mids))
		);
		this.pc.onnegotiationneeded = () => hooks.negotiationNeeded();
		this.pc.onconnectionstatechange = () => hooks.state(this.pc.connectionState);
		this.pc.onicecandidate = (e) => hooks.candidate(e.candidate ? e.candidate.candidate : null, e.candidate ? e.candidate.sdpMid : null);
		this.pc.ontrack = (e) => this.onTrack(e);
		if (mic) this.addSender(mic, 'audio');
	}

	/** A send transceiver for `track`; its frames go through the worker. */
	addSender(track: MediaStreamTrack, kind: VoiceTrackKind, encodings?: RTCRtpEncodingParameters[]): RTCRtpTransceiver {
		const t = this.pc.addTransceiver(track, { direction: 'sendonly', sendEncodings: encodings });
		only(t, kind === 'audio' || kind === 'screen_audio' ? 'audio' : 'video', kind === 'audio' || kind === 'screen_audio' ? 'audio/opus' : 'video/vp8');
		this.kinds.set(t, kind);
		this.sframe.attach(t.sender, 'send', kind === 'audio' || kind === 'screen_audio' ? 'audio' : 'video');
		return t;
	}

	/** Another microphone: the sender keeps its transceiver and takes the new track. */
	async replaceMic(track: MediaStreamTrack) {
		for (const [t, kind] of this.kinds) if (kind === 'audio') await t.sender.replaceTrack(track);
	}

	/** Stops sending a source: the m-line stays (inactive) and the offer no longer carries it. */
	removeSender(t: RTCRtpTransceiver) {
		this.kinds.delete(t);
		try {
			t.stop();
		} catch {
			void t.sender.replaceTrack(null);
			t.direction = 'inactive';
		}
	}

	private onTrack(e: RTCTrackEvent) {
		const mid = e.transceiver.mid;
		if (!mid) return;
		const kind = e.track.kind === 'audio' ? 'audio' : 'video';
		this.sframe.attach(e.receiver, 'recv', kind, mid);
		// One stream per track: the SFU names all tracks of a sender with one stream id, so
		// `e.streams[0]` would put its microphone and screen audio in one stream, and each audio
		// element would play both (Chromium plays only the first audio track of a stream).
		const stream = new MediaStream([e.track]);
		if (kind === 'audio') this.play(mid, stream);
		this.hooks.remote({ mid, kind, track: e.track, stream });
	}

	private play(mid: string, stream: MediaStream) {
		// A new track on a reused mid (a share started again): the old element goes.
		const old = this.audioEls.get(mid);
		if (old) {
			old.srcObject = null;
			old.remove();
		}
		const el = document.createElement('audio');
		el.autoplay = true;
		el.srcObject = stream;
		el.muted = this.deafened;
		el.hidden = true;
		document.body.append(el);
		if (this.sinkId) void (el as HTMLAudioElement & { setSinkId?(id: string): Promise<void> }).setSinkId?.(this.sinkId).catch(() => {});
		void el.play().catch(() => {});
		this.audioEls.set(mid, el);
		// The sender stopped the track (a share ended): its element goes too.
		stream.getTracks()[0]?.addEventListener('ended', () => {
			if (this.audioEls.get(mid) !== el) return;
			el.srcObject = null;
			el.remove();
			this.audioEls.delete(mid);
		});
	}

	setDeafened(on: boolean) {
		this.deafened = on;
		for (const el of this.audioEls.values()) el.muted = on;
	}

	async setSink(id: string) {
		this.sinkId = id;
		for (const el of this.audioEls.values()) await (el as HTMLAudioElement & { setSinkId?(id: string): Promise<void> }).setSinkId?.(id).catch(() => {});
	}

	setTracks(tracks: VoiceTrack[]) {
		this.sframe.setTracks(tracks);
	}

	async createOffer(iceRestart: boolean) {
		const offer = await this.pc.createOffer({ iceRestart });
		await this.pc.setLocalDescription({ type: 'offer', sdp: dropExtensions(offer.sdp ?? '') });
		const sdp = this.pc.localDescription?.sdp ?? '';
		const tracks: { mid: string; track: VoiceTrackKind }[] = [];
		for (const [t, track] of this.kinds) if (t.mid) tracks.push({ mid: t.mid, track });
		return { sdp, tracks };
	}

	async acceptOffer(sdp: string) {
		await this.pc.setRemoteDescription({ type: 'offer', sdp });
		await this.pc.setLocalDescription();
		return this.pc.localDescription?.sdp ?? '';
	}

	async acceptAnswer(sdp: string) {
		await this.pc.setRemoteDescription({ type: 'answer', sdp });
	}

	async rollback() {
		await this.pc.setLocalDescription({ type: 'rollback' });
	}

	async addCandidate(candidate: string | null, sdpMid: string | null) {
		try {
			await this.pc.addIceCandidate(candidate ? { candidate, sdpMid } : null);
		} catch {
			/* a candidate for a connection that moved on */
		}
	}

	connectionState() {
		return this.pc.connectionState;
	}

	setIceServers(servers: VoiceIceServer[]) {
		this.pc.setConfiguration({ ...this.pc.getConfiguration(), iceServers: servers });
	}

	setMediaKeys(keys: VoiceKeyUpdate) {
		this.sframe.setKeys(keys);
	}

	private held = false;
	private quieted = false;

	/** Stops playing what arrives and reporting on the connection: this device is done with it. */
	quiet() {
		this.quieted = true;
		for (const el of this.audioEls.values()) {
			el.srcObject = null;
			el.remove();
		}
		this.audioEls.clear();
		this.pc.onconnectionstatechange = null;
		this.pc.onnegotiationneeded = null;
		this.pc.onicecandidate = null;
		this.pc.ontrack = null;
	}

	/** Keeps the connection open, silent, through `close` until the returned function is called. */
	hold(): () => void {
		this.quiet();
		this.held = true;
		return () => {
			this.held = false;
			this.close();
		};
	}

	close() {
		this.quiet();
		if (this.held) return;
		this.pc.close();
		this.sframe.close();
	}
}
