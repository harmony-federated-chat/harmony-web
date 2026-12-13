// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Voice room logic with no browser or client library in it: who is in a room, who is
 * speaking, what the call panel says (harmony-voice §2). */

import type { MediaStatus, RoomState } from '../voice/types';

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
}

/** The participants of one room, in the order they joined. The speaking list holds connection ids (§2.6). */
export function roomMembers(states: RoomState[], speaking: string[], nameOf: (fid: string) => string): RoomMember[] {
	const talking = new Set(speaking);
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
				screen: s.screen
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
