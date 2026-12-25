// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** What the page knows about voice, independent of the client library: the engine the
 * `Backend` offers (`voice()`), implemented by `WasmVoiceEngine` over harmony-wasm and the
 * browser's WebRTC, and faked in tests. Names follow harmony-voice §2. */

/** One participant's stay in a room (the fields the UI uses of the host's voice state). */
export interface RoomState {
	channel_id: string;
	connection_id: string;
	fid: string;
	self_mute: boolean;
	self_deaf: boolean;
	server_mute: boolean;
	server_deaf: boolean;
	camera: boolean;
	screen: boolean;
	screen_audio: boolean;
	joined_at: number;
}

/** `pc.connectionState`, plus whether the SFrame keys of the room have arrived. */
export interface MediaStatus {
	state: 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed';
	keysReady: boolean;
}

export interface JoinOptions {
	selfMute: boolean;
	selfDeaf: boolean;
	/** Ring the other people of a DM when this join starts the call (harmony-voice §3.2). */
	ring?: boolean;
}

/** A DM call, live or ended (harmony-voice §3.1). */
export interface CallInfo {
	id: string;
	channel_id: string;
	started_by: string;
	started_at: number;
	ended_at: number | null;
	ringing: string[];
	participants: string[];
	joined: string[];
	declined: string[];
	missed: string[];
	/** Only in the `ready` dispatch: the ring is silent for this account (§8.2). */
	muted?: boolean;
}

/** What the host says about calls (harmony-voice §8.2), as the page's engine passes it on. */
export type CallEvent =
	| { type: 'ready'; calls: CallInfo[] }
	| { type: 'ring'; call: CallInfo; muted: boolean }
	| { type: 'ringStop'; channelId: string; callId: string; reason: string }
	| { type: 'changed'; name: string; call: CallInfo }
	| { type: 'missed'; channelId: string; callId: string; from: string }
	/** A connection went from a room: `reason` `left` when they left it, else it was lost or removed. */
	| { type: 'left'; channelId: string; connectionId: string; fid: string; reason: string };

/** A picture to show in the call: a person's camera or screen. */
export interface VoiceTile {
	id: string;
	fid: string;
	kind: 'camera' | 'screen';
	/** The sender's connection (the speaking set and the active speaker name connections). */
	connectionId: string;
	local: boolean;
	stream: MediaStream | null;
}

/** The call of this device, see `VoiceEngine.call`. */
export interface EngineCall {
	channel: string;
	reconnecting: boolean;
	selfMute: boolean;
	selfDeaf: boolean;
}

export interface VoiceEngine {
	/** The host that holds `channel` lists voice (harmony-voice §1). */
	available(channel: string): Promise<boolean>;
	/** Why this browser cannot join a call (no encoded media transforms: it could not encrypt), else null. */
	unsupported?(): string | null;
	join(channel: string, opts: JoinOptions): Promise<void>;
	leave(): Promise<void>;
	setSelf(channel: string, mute: boolean, deaf: boolean): Promise<void>;
	setCamera(on: boolean): Promise<void>;
	setScreen(on: boolean): Promise<void>;
	/** Cache reads: they change together with `onChange`. */
	room(channel: string): RoomState[];
	/** Channels that have someone in them, for the channel list. */
	busyRooms(): string[];
	speaking(channel: string): string[];
	/** This device's own microphone is in use (its local level, §2.6). */
	localSpeaking?(): boolean;
	/** Connections whose media failed the SFrame source check repeatedly (§6.5). */
	unverified?(): string[];
	/** This device's own state in its room, or null when not connected. */
	own(): RoomState | null;
	/** The call of this device: it stays through a loss or a move (`reconnecting`) while `own()` is
	 * null, and ends when the client library gives up or the user leaves. `selfMute` and `selfDeaf`
	 * are the user's own choice, as applied to the microphone. Null when not in a call. */
	call?(): EngineCall | null;
	status(): MediaStatus;
	tiles(): VoiceTile[];
	/** The room's active speaker (a connection id), for the big tile (§4.6). */
	active(channel: string): string | null;
	/** Chooses the simulcast layer of each received video (`q`, `h`, `f` or `off`, §4.5). */
	subscribe(choices: { mid: string; layer: string }[]): void;
	/** A moderator's actions on a participant of a room (§2.5). */
	moderate(channel: string, fid: string, patch: { server_mute?: boolean; server_deaf?: boolean }): Promise<void>;
	move(channel: string, fid: string, to: string): Promise<void>;
	disconnect(channel: string, fid: string): Promise<void>;
	/** The microphones, cameras and speakers of this device, and the chosen ones. */
	devices(): Promise<Devices>;
	setDevice(kind: 'mic' | 'camera' | 'speaker', id: string): Promise<void>;
	/** The live calls of the DMs of this account (a browser build with calls). */
	dmCalls?(): CallInfo[];
	/** Call events: rings, their end, changes of a call. */
	onCall?(listener: (e: CallEvent) => void): () => void;
	/** Declines a ring (§3.3). */
	decline?(channel: string): Promise<void>;
	/** The ended calls of a DM, newest first (§3.4). */
	records?(channel: string, after?: string): Promise<{ items: CallInfo[]; next: string | null }>;
	/** Called after any of the above may have changed; returns the unsubscribe. */
	onChange(listener: () => void): () => void;
}

export interface DeviceInfo {
	id: string;
	label: string;
}
export interface Devices {
	mics: DeviceInfo[];
	cameras: DeviceInfo[];
	speakers: DeviceInfo[];
	mic: string;
	camera: string;
	speaker: string;
}
