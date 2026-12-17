// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The page's side of the media transform worker (`sframe-worker.ts`): hooks the worker into the
 * senders and receivers of a peer connection and forwards the room's keys and tracks. */

import type { VoiceKeyUpdate, VoiceTrack } from './wire';

export interface SframeCounters {
	sendEncrypted: number;
	decrypted: number;
	dropped: number;
	noKey: number;
	futureEpoch: number;
	mismatch: number;
	other: number;
}

type Transformable = { transform?: unknown; createEncodedStreams?: () => { readable: ReadableStream; writable: WritableStream } };
declare const RTCRtpScriptTransform: (new (worker: Worker, options?: unknown) => unknown) | undefined;

/** Whether this browser can transform encoded media (Encoded Transform: `RTCRtpScriptTransform`,
 * or the older insertable streams). Without it a call would go out unencrypted, so none is made. */
export function encodedTransformSupported(): boolean {
	if (typeof RTCRtpSender === 'undefined') return false;
	if (typeof RTCRtpScriptTransform !== 'undefined') return true;
	return typeof (RTCRtpSender.prototype as unknown as Transformable).createEncodedStreams === 'function';
}

export const scriptTransform = (): boolean => typeof RTCRtpScriptTransform !== 'undefined';

export class SframeWorker {
	private worker = new Worker(new URL('./sframe-worker.ts', import.meta.url), { type: 'module' });
	private asked = 0;
	private taken = new WeakSet<object>();
	private waiting = new Map<number, (c: SframeCounters) => void>();
	/** The worker has the keys of at least one epoch. */
	keysReady = false;

	constructor(
		private onCatchUp: () => void,
		private onKeys: () => void,
		private onUnverified: (mids: string[]) => void = () => {}
	) {
		this.worker.onmessage = (e: MessageEvent) => {
			const m = e.data as { type: string; id?: number; counters?: SframeCounters; ready?: boolean; mids?: string[] };
			if (m.type === 'catchUp') this.onCatchUp();
			else if (m.type === 'unverified') this.onUnverified(m.mids ?? []);
			else if (m.type === 'keys') {
				this.keysReady = !!m.ready;
				this.onKeys();
			} else if (m.type === 'stats' && m.id !== undefined) {
				this.waiting.get(m.id)?.(m.counters!);
				this.waiting.delete(m.id);
			}
		};
	}

	setKeys(update: VoiceKeyUpdate) {
		this.worker.postMessage({ type: 'keys', update });
	}

	setTracks(tracks: VoiceTrack[]) {
		this.worker.postMessage({ type: 'tracks', tracks });
	}

	/** Puts the transform on a sender (`mid` is not known before the first negotiation: unused). */
	attach(rtp: RTCRtpSender | RTCRtpReceiver, side: 'send' | 'recv', kind: 'audio' | 'video', mid?: string) {
		const options = { side, kind, mid };
		if (typeof RTCRtpScriptTransform !== 'undefined') {
			(rtp as unknown as Transformable).transform = new RTCRtpScriptTransform(this.worker, options);
			return;
		}
		// A receiver's streams can be taken once; its track event fires again when a mid is reused.
		if (this.taken.has(rtp)) return;
		this.taken.add(rtp);
		const streams = (rtp as unknown as Transformable).createEncodedStreams!();
		this.worker.postMessage({ type: 'streams', options, readable: streams.readable, writable: streams.writable }, [streams.readable, streams.writable]);
	}

	stats(): Promise<SframeCounters> {
		const id = ++this.asked;
		return new Promise((resolve) => {
			this.waiting.set(id, resolve);
			this.worker.postMessage({ type: 'stats', id });
		});
	}

	close() {
		this.worker.terminate();
	}
}
