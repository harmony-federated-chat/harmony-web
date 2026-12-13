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
}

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
