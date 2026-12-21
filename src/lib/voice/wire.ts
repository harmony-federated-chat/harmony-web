// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The voice part of the harmony-wasm package as plain types (`crates/harmony-wasm/src/voice.rs`,
 * `typescript_custom_section`), like `backend/wasm-api.ts` does for the rest. */

export interface VoiceWireState {
	channel_id: string;
	community_id: string | null;
	connection_id: string;
	fid: string;
	session_id: string;
	self_mute: boolean;
	self_deaf: boolean;
	server_mute: boolean;
	server_deaf: boolean;
	suppress: boolean;
	camera: boolean;
	screen: boolean;
	screen_audio: boolean;
	joined_at: number;
	verification: string;
}
export interface VoiceIceServer {
	urls: string[];
	username?: string;
	credential?: string;
}
export interface VoiceJoin {
	state: VoiceWireState;
	participants: VoiceWireState[];
	ice_servers: VoiceIceServer[];
	expires_at: number;
	call: Record<string, unknown> | null;
}
/** A received track and whose it is; attribute media only to `source`. */
export interface VoiceTrack {
	mid: string;
	source: string;
	fid: string;
	session_id: string;
	track: string;
}
export interface VoiceSpeaking {
	channel_id: string;
	speaking: string[];
	active: string | null;
}
export type VoiceTrackKind = 'audio' | 'camera' | 'screen' | 'screen_audio';
export interface VoiceKeyUpdate {
	channel_id: string;
	connection_id: string;
	group_id: string;
	epoch: number;
	epoch_secret: string;
	own_leaf: number | null;
	members: { leaf: number; fid: string; session_id: string }[];
}
export interface PeerMedia {
	createOffer(iceRestart: boolean): Promise<{ sdp: string; tracks: { mid: string; track: VoiceTrackKind }[] }>;
	acceptOffer(sdp: string): Promise<string>;
	acceptAnswer(sdp: string): Promise<void>;
	rollback(): Promise<void>;
	addCandidate(candidate: string | null, sdpMid: string | null): Promise<void>;
	connectionState(): 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed';
	setIceServers(servers: VoiceIceServer[]): void;
	setMediaKeys(keys: VoiceKeyUpdate): void;
	close(): void;
}
export type VoiceWireEvent =
	| { type: 'voiceReady'; host: string }
	| { type: 'voiceStateUpdated'; host: string; state: VoiceWireState }
	| { type: 'voiceStateRemoved'; host: string; channel_id: string; connection_id: string; fid: string; reason: string }
	| ({ type: 'voiceSpeaking'; host: string } & VoiceSpeaking)
	| { type: 'voiceDisconnected'; host: string; channel_id: string; connection_id: string; reason: string; to_channel_id: string | null; by: string | null }
	| { type: 'voiceLost'; host: string; channel_id: string }
	| { type: 'voiceJoined'; host: string; channel_id: string; connection_id: string }
	| { type: 'voiceTracks'; host: string; connection_id: string; tracks: VoiceTrack[] }
	| { type: 'voiceLayers'; host: string; mid: string; active: string[] }
	| { type: 'voiceSignalError'; host: string; command: string; code: string; reason: string }
	| { type: 'callChanged'; host: string; name: string; call: Record<string, unknown> }
	| { type: 'callRing'; host: string; call: Record<string, unknown>; muted: boolean }
	| { type: 'callRingStop'; host: string; channel_id: string; call_id: string; reason: string }
	| { type: 'callMissed'; host: string; channel_id: string; call_id: string; from: string };

/** The voice methods of the chat client (`WasmChat`). */
export interface WasmVoice {
	voiceAvailable(channel: string): Promise<boolean>;
	joinVoice(channel: string, options: { self_mute?: boolean; self_deaf?: boolean; ring?: boolean }, makeMedia: (join: VoiceJoin) => PeerMedia | Promise<PeerMedia>): Promise<VoiceJoin>;
	leaveVoice(channel: string): Promise<void>;
	setVoiceSelf(channel: string, mute?: boolean | null, deaf?: boolean | null): Promise<VoiceWireState>;
	moderateVoice(channel: string, fid: string, patch: { server_mute?: boolean; server_deaf?: boolean }): Promise<VoiceWireState>;
	moveVoiceMember(channel: string, fid: string, to: string): Promise<void>;
	disconnectVoiceMember(channel: string, fid: string): Promise<void>;
	setVoiceMemberState(community: string, fid: string, patch: { server_mute?: boolean; server_deaf?: boolean }): Promise<{ server_mute: boolean; server_deaf: boolean }>;
	voiceRoom(channel: string): VoiceWireState[];
	voiceBusyRooms(): { host: string; channel_id: string }[];
	voiceSpeaking(channel: string): VoiceSpeaking | null;
	voiceOwn(): VoiceWireState | null;
	/** The call, also while core joins again (`reconnecting`); null once it ended. */
	voiceCall(): { channel_id: string; reconnecting: boolean; self_mute: boolean; self_deaf: boolean } | null;
	voiceTracks(channel: string): VoiceTrack[];
	voiceNegotiationNeeded(channel: string): Promise<void>;
	voiceMediaState(channel: string, state: string): Promise<void>;
	voiceMediaCatchUp(channel: string): Promise<void>;
	voiceRestartIce(channel: string): Promise<void>;
	voiceLocalCandidate(channel: string, candidate: string | null, sdpMid: string | null): void;
	voiceSubscribe(channel: string, choices: { mid: string; layer: string }[]): void;
	voiceCalls(): Record<string, unknown>[];
	getCall(channel: string): Promise<Record<string, unknown>>;
	ringCall(channel: string, fids?: string[] | null): Promise<Record<string, unknown>>;
	declineCall(channel: string): Promise<void>;
	listCalls(channel: string, after?: string | null, limit?: number | null): Promise<{ items: Record<string, unknown>[]; next: string | null }>;
}
