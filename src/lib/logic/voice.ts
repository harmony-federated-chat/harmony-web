// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Voice room logic with no browser or client library in it: who is in a room, who is
 * speaking, what the call panel says (harmony-voice §2). */

import type { CallEvent, CallInfo, MediaStatus, RoomState } from '../voice/types';
import type { VoiceWireEvent } from '../voice/wire';

export interface RoomMember {
	fid: string;
	connectionId: string;
	name: string;
	/** Speaking ring: the host says they speak, and they are not muted. */
	speaking: boolean;
	muted: boolean;
	deafened: boolean;
	/** Muted by a moderator (not by themselves). */
	serverMuted: boolean;
	camera: boolean;
	screen: boolean;
	/** The SFrame source check failed repeatedly for their media (§6.5): not to be trusted. */
	unverified: boolean;
}

/** What only this device knows: its own connection and microphone level (§2.6), and the connections
 * whose media failed the source check (§6.5). */
export interface RoomExtras {
	own?: string;
	ownSpeaking?: boolean;
	unverified?: string[];
}

/** The participants of one room, in the order they joined. The speaking list holds connection ids (§2.6). */
export function roomMembers(states: RoomState[], speaking: string[], nameOf: (fid: string) => string, extra: RoomExtras = {}): RoomMember[] {
	const talking = new Set(speaking);
	if (extra.own && extra.ownSpeaking) talking.add(extra.own);
	const bad = new Set(extra.unverified ?? []);
	return [...states]
		.sort((a, b) => a.joined_at - b.joined_at || a.fid.localeCompare(b.fid) || a.connection_id.localeCompare(b.connection_id))
		.map((s) => {
			const muted = s.self_mute || s.server_mute || s.self_deaf || s.server_deaf;
			return {
				fid: s.fid,
				connectionId: s.connection_id,
				name: nameOf(s.fid),
				speaking: talking.has(s.connection_id) && !muted,
				muted: s.self_mute || s.server_mute,
				deafened: s.self_deaf || s.server_deaf,
				serverMuted: s.server_mute,
				camera: s.camera,
				screen: s.screen,
				unverified: bad.has(s.connection_id)
			};
		});
}

export type CallPhase = 'connecting' | 'connected' | 'reconnecting' | 'failed';

/** The connection as the panel shows it: media flows once the transport is up and the SFrame
 * keys of the room arrived (without keys nothing is sent or readable, harmony-voice §6.4). */
export function callPhase(s: MediaStatus): CallPhase {
	if (s.state === 'failed' || s.state === 'closed') return 'failed';
	if (s.state === 'disconnected') return 'reconnecting';
	return s.state === 'connected' && s.keysReady ? 'connected' : 'connecting';
}

export function phaseText(p: CallPhase): string {
	return { connecting: 'Connecting...', connected: 'Voice connected', reconnecting: 'Reconnecting...', failed: 'Connection lost' }[p];
}

export type Layer = 'q' | 'h' | 'f' | 'off';

/** The simulcast layer for a tile by what is shown of it (§4.5): hidden ones are paused,
 * thumbnails get `q`, tiles `h`, big or focused ones `f`. A screen share has no `q`. */
export function layerFor(t: { kind: 'camera' | 'screen'; width: number; visible: boolean; focused: boolean }): Layer {
	if (!t.visible) return 'off';
	if (t.focused || t.width >= 640) return 'f';
	if (t.kind === 'camera' && t.width <= 240) return 'q';
	return 'h';
}

export interface TileSize {
	width: number;
	visible: boolean;
}

/** The `rtc.subscribe` choice for each received video tile; a tile not reported yet is paused. */
export function layerChoices(tiles: { id: string; kind: 'camera' | 'screen'; local: boolean }[], sizes: Record<string, TileSize>, focus: string | null): { mid: string; layer: Layer }[] {
	return tiles
		.filter((t) => !t.local)
		.map((t) => {
			const s = sizes[t.id];
			return { mid: t.id, layer: layerFor({ kind: t.kind, width: s?.width ?? 0, visible: !!s?.visible, focused: focus === t.id }) };
		});
}

/** Speaker view: the big tile is the one the user focused, else a screen share, else the active
 * speaker's camera, else the first; the rest are thumbnails (§4.6). */
export function arrangeTiles(tiles: { id: string; kind: 'camera' | 'screen'; connectionId: string }[], active: string | null, focus: string | null): { main: string | null; others: string[] } {
	const main = tiles.find((t) => t.id === focus) ?? tiles.find((t) => t.kind === 'screen') ?? tiles.find((t) => active && t.connectionId === active) ?? tiles[0];
	return { main: main?.id ?? null, others: tiles.filter((t) => t !== main).map((t) => t.id) };
}

/** Someone in a voice room, and what the user may do to them (harmony-voice §2.5). */
export interface VoiceSubject {
	/** The room they are in, null when not in one. */
	inRoom: string | null;
	isMe: boolean;
	/** `MUTE_MEMBERS`, `DEAFEN_MEMBERS`, `MOVE_MEMBERS`. */
	mute: boolean;
	deafen: boolean;
	move: boolean;
	serverMuted: boolean;
	serverDeaf: boolean;
	/** The community's other voice channels. */
	others: { id: string; name: string }[];
}

export type VoiceItem = { kind: 'mute' | 'deafen' | 'disconnect' } | { kind: 'move'; to: string; name: string };

export function voiceItems(s: VoiceSubject): VoiceItem[] {
	if (!s.inRoom || s.isMe) return [];
	const out: VoiceItem[] = [];
	if (s.mute) out.push({ kind: 'mute' });
	if (s.deafen) out.push({ kind: 'deafen' });
	if (s.move) {
		for (const o of s.others) if (o.id !== s.inRoom) out.push({ kind: 'move', to: o.id, name: o.name });
		out.push({ kind: 'disconnect' });
	}
	return out;
}

/** The menu line; the mute and deafen lines say what they will do. */
export function voiceItemLabel(i: VoiceItem, s?: Pick<VoiceSubject, 'serverMuted' | 'serverDeaf'>): string {
	switch (i.kind) {
		case 'mute':
			return s?.serverMuted ? 'Remove server mute' : 'Server mute';
		case 'deafen':
			return s?.serverDeaf ? 'Remove server deafen' : 'Server deafen';
		case 'move':
			return `Move to ${i.name}`;
		case 'disconnect':
			return 'Disconnect from voice';
	}
}

/** Whether this device's own microphone is in use, from its level (0 to 1, RMS) over time, as the
 * own speaking indicator (§2.6): on above a threshold, held a moment so it does not flicker. */
export class SpeakingMeter {
	private lastLoud = -Infinity;
	constructor(
		private threshold = 0.02,
		private holdMs = 300
	) {}
	push(level: number, now: number): boolean {
		if (level >= this.threshold) this.lastLoud = now;
		return now - this.lastLoud <= this.holdMs;
	}
}

/** Counts consecutive frames whose source check failed, per track (`mid`): after `limit` in a row
 * the track is not verified (§6.5, the SFU swapped streams) until a good frame comes. */
export class MismatchCounter {
	private runs = new Map<string, number>();
	constructor(private limit = 5) {}
	/** One failed frame; true once the track is not verified. */
	mismatch(mid: string): boolean {
		const n = (this.runs.get(mid) ?? 0) + 1;
		this.runs.set(mid, n);
		return n >= this.limit;
	}
	/** A good frame; true if the track was not verified until now. */
	ok(mid: string): boolean {
		const was = (this.runs.get(mid) ?? 0) >= this.limit;
		if (this.runs.has(mid)) this.runs.delete(mid);
		return was;
	}
	bad(): string[] {
		return [...this.runs].filter(([, n]) => n >= this.limit).map(([m]) => m);
	}
}

export interface ChosenDevices {
	mic: string;
	camera: string;
	speaker: string;
}

/** The device choices saved in local storage; anything unreadable is "the default". */
export function parseChosenDevices(raw: string | null): ChosenDevices {
	const out: ChosenDevices = { mic: '', camera: '', speaker: '' };
	try {
		const v = JSON.parse(raw ?? '{}') as Record<string, unknown>;
		for (const k of ['mic', 'camera', 'speaker'] as const) if (typeof v[k] === 'string') out[k] = v[k] as string;
	} catch {
		// not saved yet, or damaged
	}
	return out;
}

/** A ring this device shows: someone in a DM is calling the account (harmony-voice §3.2). */
export interface Incoming {
	callId: string;
	channel: string;
	from: string;
	/** A muted ring shows, without a sound (the DM is muted, or the account is on do-not-disturb). */
	muted: boolean;
}

/** The rings on screen after a call event. A ring ends by the host's word (`ringStop`), by the call
 * ending, or by an update that no longer lists the account as ringing; `ready` (after a reconnect)
 * adds the calls that ring it now. */
export function reduceIncoming(list: Incoming[], e: CallEvent, me: string): Incoming[] {
	switch (e.type) {
		case 'ring': {
			const next: Incoming = { callId: e.call.id, channel: e.call.channel_id, from: e.call.started_by, muted: e.muted };
			return [...list.filter((i) => i.callId !== next.callId), next];
		}
		case 'ringStop':
			return list.filter((i) => i.callId !== e.callId);
		case 'changed':
			if (e.name === 'call.end' || !e.call.ringing.includes(me)) return list.filter((i) => i.callId !== e.call.id);
			return list;
		case 'ready': {
			const ringing = e.calls.filter((c) => c.ringing.includes(me));
			const known = new Map(list.map((i) => [i.callId, i]));
			// The host's word on `muted` wins; an older host sends none, then what was known stays.
			return ringing.map((c) => ({
				callId: c.id,
				channel: c.channel_id,
				from: c.started_by,
				muted: c.muted ?? known.get(c.id)?.muted ?? false
			}));
		}
		default:
			return list;
	}
}

/** The line of an ended call in the DM timeline (harmony-voice §3.4). */
export function callRecordText(call: CallInfo, me: string, nameOf: (fid: string) => string): string {
	if (call.missed.includes(me)) return `Missed call from ${nameOf(call.started_by)}`;
	const others = call.joined.filter((f) => f !== call.started_by);
	if (others.length === 0) return call.started_by === me && call.declined.length > 0 && call.missed.length === 0 ? 'Call declined' : 'Call, no answer';
	const minutes = Math.floor(((call.ended_at ?? call.started_at) - call.started_at) / 60_000);
	if (minutes < 1) return 'Call, less than a minute';
	if (minutes < 60) return `Call, ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
	return `Call, ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** The call event of a wire event from the client library, if it is one. `calls` reads the live calls
 * (the `ready` dispatch lists them). */
export function callEventOf(e: VoiceWireEvent, calls: () => CallInfo[]): CallEvent | null {
	switch (e.type) {
		case 'voiceReady':
			return { type: 'ready', calls: calls() };
		case 'callRing':
			return { type: 'ring', call: e.call as unknown as CallInfo, muted: e.muted };
		case 'callRingStop':
			return { type: 'ringStop', channelId: e.channel_id, callId: e.call_id, reason: e.reason };
		case 'callChanged':
			return { type: 'changed', name: e.name, call: e.call as unknown as CallInfo };
		case 'voiceStateRemoved':
			return { type: 'left', channelId: e.channel_id, connectionId: e.connection_id, fid: e.fid, reason: e.reason };
		case 'callMissed':
			return { type: 'missed', channelId: e.channel_id, callId: e.call_id, from: e.from };
		default:
			return null;
	}
}
