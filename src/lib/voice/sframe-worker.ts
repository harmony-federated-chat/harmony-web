// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/// <reference lib="webworker" />

/**
 * The media transform worker (harmony-voice §6): every encoded audio and video frame of the
 * call passes through here. Frames to send are SFrame-encrypted with the sender key of the room's
 * group, received frames are decrypted with the key of the participant that `rtc.tracks` says
 * made them. The crypto is `harmony-sframe-wasm`; one context per worker, shared by all
 * transforms (the frame counter is per sender key, across tracks).
 *
 * Frames are dropped, never passed on unprotected: no keys yet (`no_key`), a bad frame, an
 * unknown sender. A frame from an epoch not known yet waits up to 500 ms for the keys and asks
 * the page to catch up (§6.4).
 */

import { MismatchCounter } from '../logic/voice';
import type { VoiceKeyUpdate, VoiceTrack } from './wire';

/** Tracks whose frames repeatedly fail the source check (§6.5); the page marks them not verified. */
const mismatches = new MismatchCounter();
let reported = '';
function reportUnverified() {
	const mids = mismatches.bad();
	if (mids.join() === reported) return;
	reported = mids.join();
	postMessage({ type: 'unverified', mids });
}

interface Context {
	setKeys(update: unknown, nowMs: number): void;
	readonly ready: boolean;
	encrypt(codec: string, frame: Uint8Array): Uint8Array;
	decrypt(codec: string, frame: Uint8Array, connectionId: string, fid: string, sessionId: string, nowMs: number): Uint8Array;
}
interface Module {
	default(): Promise<unknown>;
	SframeContext: new () => Context;
}
const packages = import.meta.glob<Module>('../wasm-sframe/harmony_sframe_wasm.js');

/** What a transform tells us about its stream. */
interface Options {
	side: 'send' | 'recv';
	kind: 'audio' | 'video';
	mid?: string;
}
interface Frame {
	data: ArrayBuffer;
}
interface Transformer {
	readable: ReadableStream<Frame>;
	writable: WritableStream<Frame>;
	options: Options;
}
interface TransformEvent extends Event {
	transformer: Transformer;
}

const WAIT_MS = 500;
const counters = { sendEncrypted: 0, decrypted: 0, dropped: 0, noKey: 0, futureEpoch: 0, mismatch: 0, other: 0 };

const loading: Promise<Context> = (async () => {
	const load = Object.values(packages)[0];
	if (!load) throw new Error('This build of the app has no SFrame module (harmony-sframe-wasm).');
	const mod = await load();
	await mod.default();
	return new mod.SframeContext();
})();

const tracks = new Map<string, VoiceTrack>();
/** Resolved whenever keys or tracks change: the waiters of a frame retry then. */
let changed: Promise<void> = Promise.resolve();
let wake: () => void = () => {};
const arm = () => {
	changed = new Promise((r) => (wake = r));
};
arm();
const bump = () => {
	const w = wake;
	arm();
	w();
};
const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let catchUpAsked = 0;
function askCatchUp() {
	const now = Date.now();
	if (now - catchUpAsked < 1000) return;
	catchUpAsked = now;
	postMessage({ type: 'catchUp' });
}

const codecOf = (kind: 'audio' | 'video') => (kind === 'audio' ? 'opus' : 'vp8');
const exact = (u: Uint8Array): ArrayBuffer => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

async function encryptFrame(ctx: Context, kind: Options['kind'], frame: Frame): Promise<boolean> {
	try {
		frame.data = exact(ctx.encrypt(codecOf(kind), new Uint8Array(frame.data)));
		counters.sendEncrypted++;
		return true;
	} catch (e) {
		count(e);
		return false;
	}
}

function count(e: unknown) {
	counters.dropped++;
	const code = e instanceof Error ? e.message : String(e);
	if (code === 'no_key') counters.noKey++;
	else if (code === 'future_epoch') counters.futureEpoch++;
	else if (code === 'source_mismatch') counters.mismatch++;
	else counters.other++;
}

async function decryptFrame(ctx: Context, kind: Options['kind'], mid: string, frame: Frame): Promise<boolean> {
	const deadline = Date.now() + WAIT_MS;
	for (;;) {
		const source = tracks.get(mid);
		if (source) {
			try {
				const out = ctx.decrypt(codecOf(kind), new Uint8Array(frame.data), source.source, source.fid, source.session_id, Date.now());
				frame.data = exact(out);
				counters.decrypted++;
				if (mismatches.ok(mid)) reportUnverified();
				return true;
			} catch (e) {
				const code = e instanceof Error ? e.message : String(e);
				if (code !== 'future_epoch' && code !== 'no_key') {
					if (code === 'source_mismatch' && mismatches.mismatch(mid)) reportUnverified();
					count(e);
					return false;
				}
				if (code === 'future_epoch') askCatchUp();
				if (Date.now() >= deadline) {
					count(e);
					return false;
				}
			}
		} else if (Date.now() >= deadline) {
			counters.dropped++;
			return false;
		}
		await Promise.race([changed, later(Math.max(1, deadline - Date.now()))]);
	}
}

/** Runs one stream through the crypto. */
function pipe(options: Options, readable: ReadableStream<Frame>, writable: WritableStream<Frame>) {
	const transform = new TransformStream<Frame, Frame>({
		async transform(frame, controller) {
			const ctx = await loading;
			const ok = options.side === 'send' ? await encryptFrame(ctx, options.kind, frame) : await decryptFrame(ctx, options.kind, options.mid ?? '', frame);
			if (ok) controller.enqueue(frame);
		}
	});
	readable.pipeThrough(transform).pipeTo(writable).catch(() => {});
}

(self as unknown as { onrtctransform: (e: TransformEvent) => void }).onrtctransform = (event) => {
	const { transformer } = event;
	pipe(transformer.options, transformer.readable, transformer.writable);
};

type In =
	| { type: 'keys'; update: VoiceKeyUpdate }
	| { type: 'tracks'; tracks: VoiceTrack[] }
	| { type: 'stats'; id: number }
	| { type: 'streams'; options: Options; readable: ReadableStream<Frame>; writable: WritableStream<Frame> };

self.onmessage = (e: MessageEvent<In>) => {
	const m = e.data;
	switch (m.type) {
		case 'keys':
			void loading.then((ctx) => {
				ctx.setKeys(m.update, Date.now());
				bump();
				postMessage({ type: 'keys', ready: ctx.ready });
			});
			break;
		case 'tracks':
			tracks.clear();
			for (const t of m.tracks) tracks.set(t.mid, t);
			bump();
			break;
		case 'stats':
			postMessage({ type: 'stats', id: m.id, counters: { ...counters } });
			break;
		case 'streams':
			pipe(m.options, m.readable, m.writable);
			break;
	}
};
