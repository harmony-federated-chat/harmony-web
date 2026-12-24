// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The page's voice state (harmony-voice §2): the rooms shown in the channel list, the call this
 * device is in and its panel (mute, deafen, camera, screen, leave). The media itself is the
 * `VoiceEngine`'s; the state here is read from it whenever it says something changed. */

import { arrangeTiles, callPhase, layerChoices, phaseText, reduceIncoming, roomMembers, type CallPhase, type Incoming, type RoomMember, type TileSize, type VoiceItem, type VoiceSubject } from '../logic/voice';
import type { CallEvent, CallInfo, Devices, VoiceEngine, VoiceTile } from '../voice/types';

export interface Call {
	channel: string;
	phase: CallPhase;
	text: string;
	/** Shown as muted, so the room does not hear the user: the own mute or deafen, or a moderator's mute. */
	muted: boolean;
	/** Shown as deafened: the user's own deafen, or a moderator's. */
	deafened: boolean;
	/** The user's own choice alone; the buttons work from these, never from what is shown. */
	selfMute: boolean;
	selfDeaf: boolean;
	serverMuted: boolean;
	camera: boolean;
	screen: boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class VoiceUi {
	/** The call this device is in, null when not in one. */
	current = $state<Call | null>(null);
	error = $state<string | null>(null);
	/** Bumped on every engine change: the rooms are read from the engine's cache. */
	private tick = $state(0);
	/** The pictures of the call (camera, screen). */
	tiles = $state<VoiceTile[]>([]);
	/** The devices of this machine, once asked for (the picker in the call panel). */
	devices = $state<Devices | null>(null);
	/** The rings on screen: people calling this account (harmony-voice §3.2). */
	incoming = $state<Incoming[]>([]);
	/** The ended calls of DMs that were opened (newest first), for the DM timeline. */
	private records = $state<Record<string, CallInfo[]>>({});
	private offCalls?: () => void;
	/** The tile the user focused (big tile, layer `f`). */
	focusId = $state<string | null>(null);
	/** What the grid reports of each tile: its width and whether it is on screen. */
	private sizes: Record<string, TileSize> = {};
	private lastChoices = '';
	/** A join is waiting for the host's answer. */
	private joining = false;
	/** Bumped by every join and leave: a join that finishes after another one, or a leave, is stale. */
	private joinSeq = 0;
	private engine?: VoiceEngine;
	private off?: () => void;
	/** Whether a mute was on before deafening, to restore it. */
	private mutedBeforeDeaf = false;
	/** The user left (or no join was made since): a call core still has is not shown again. */
	private left = false;

	constructor(
		private engineOf: () => VoiceEngine | undefined,
		private nameOf: (fid: string) => string,
		private meOf: () => string = () => '',
		/** Who is blocked: their calls do not ring (empty while the list is not known). */
		private blockedOf: () => readonly string[] = () => []
	) {}

	/** The backend has voice (a browser build with the client library). */
	get supported(): boolean {
		return !!this.get();
	}
	/** The lists of records asked for, with what came by event meanwhile. */
	private loading = new Set<{ channel: string; came: CallInfo[] }>();

	private onCall(e: CallEvent) {
		this.incoming = reduceIncoming(this.incoming, e, this.meOf());
		if (e.type === 'changed' && e.name === 'call.end') {
			for (const load of this.loading) if (load.channel === e.call.channel_id) load.came.unshift(e.call);
			const list = this.records[e.call.channel_id];
			// Only DMs whose records were loaded: the others load them when opened.
			if (list && !list.some((c) => c.id === e.call.id)) this.records[e.call.channel_id] = [e.call, ...list];
		}
	}

	/** The ring to show first. */
	get ringing(): Incoming | undefined {
		// Reading the ring is what listens for rings, on every page the ring is shown on.
		void this.get();
		return this.incoming.find((i) => !this.blockedOf().includes(i.from));
	}

	/** The live call of a DM, if there is one. */
	callIn(channel: string): CallInfo | undefined {
		void this.tick;
		return this.get()?.dmCalls?.().find((c) => c.channel_id === channel);
	}

	/** Starts a call in a DM, ringing the others (§3.2). */
	async startCall(channel: string) {
		await this.join(channel, true);
	}

	/** Answers a ring: joins the call. */
	async accept(channel: string) {
		this.incoming = this.incoming.filter((i) => i.channel !== channel);
		await this.join(channel);
	}

	async decline(channel: string) {
		const e = this.get();
		this.incoming = this.incoming.filter((i) => i.channel !== channel);
		try {
			await e?.decline?.(channel);
		} catch (err) {
			this.error = message(err);
		}
	}

	recordsIn(channel: string): CallInfo[] {
		return this.records[channel] ?? [];
	}

	async loadRecords(channel: string) {
		// Calls that end while the list is on its way may be missing from it.
		const load = { channel, came: [] as CallInfo[] };
		this.loading.add(load);
		try {
			const page = await this.get()?.records?.(channel);
			if (page) this.records[channel] = [...load.came.filter((c) => !page.items.some((p) => p.id === c.id)), ...page.items];
		} catch {
			// Records are a nicety: a host without them shows none.
		} finally {
			this.loading.delete(load);
		}
	}

	private get(): VoiceEngine | undefined {
		const e = this.engineOf();
		if (e && e !== this.engine) {
			this.off?.();
			this.engine = e;
			this.off = e.onChange(() => this.refresh());
			this.offCalls?.();
			this.offCalls = e.onCall?.((ev) => this.onCall(ev));
			// Later, because this also runs while the page is being computed.
			queueMicrotask(() => this.readRings());
		}
		return e;
	}

	/** Shows the calls that ring already: a ring can come before this listened, or before the
	 * account was known (a page that has just been opened). */
	readRings() {
		if (!this.meOf()) return;
		this.onCall({ type: 'ready', calls: this.get()?.dmCalls?.() ?? [] });
	}

	/** Why voice cannot be used in this browser, null when it can. */
	get unsupportedReason(): string | null {
		return this.get()?.unsupported?.() ?? null;
	}

	async canJoin(channel: string): Promise<boolean> {
		return (await this.get()?.available(channel)) ?? false;
	}

	/** Reads the engine's cache again: the rooms, and the call (dropped if the host ended it). */
	refresh() {
		const e = this.engine;
		this.tick++;
		if (!e) return;
		const own = e.own();
		let cur = this.current;
		if (!cur) {
			// Safety net: core has a call that the page did not leave (a join the page lost track of).
			const held = this.left || this.joining ? null : e.call?.();
			if (!held) return;
			cur = { channel: held.channel, phase: 'connecting', text: phaseText('connecting'), muted: false, deafened: false, selfMute: false, selfDeaf: false, serverMuted: false, camera: false, screen: false };
		}
		// The call stays on screen while the client library joins again (reconnecting): it goes when
		// the call does. An engine without a call state follows its connection.
		const call = e.call?.() ?? null;
		if (!own && !call) {
			// Before the host answers the join, its other events (a call starting) arrive first.
			if (this.joining) return;
			this.current = null;
			this.tiles = [];
			return;
		}
		this.tiles = e.tiles();
		for (const id of Object.keys(this.sizes)) if (!this.tiles.some((t) => t.id === id)) delete this.sizes[id];
		this.resubscribe();
		const phase = call?.reconnecting ? 'reconnecting' : callPhase(e.status());
		const selfDeaf = (call ? call.selfDeaf : own?.self_deaf) === true;
		const selfMute = (call ? call.selfMute : own?.self_mute) === true || selfDeaf;
		const deafened = selfDeaf || own?.server_deaf === true;
		this.current = {
			...cur,
			channel: call?.channel ?? own?.channel_id ?? cur.channel,
			phase,
			text: phaseText(phase),
			// Not a moderator's deafen: the room still hears the user then.
			muted: selfMute || own?.server_mute === true,
			deafened,
			selfMute,
			selfDeaf,
			serverMuted: own?.server_mute ?? false,
			camera: own?.camera ?? false,
			screen: own?.screen ?? false
		};
	}

	/** The room's active speaker (a connection id), for the stage and the preview. */
	get activeSpeaker(): string | null {
		void this.tick;
		const cur = this.current;
		return cur && this.engine ? this.engine.active(cur.channel) : null;
	}

	/** This device's connection in the call, null when not in one. */
	get ownConnection(): string | null {
		void this.tick;
		return this.engine?.own()?.connection_id ?? null;
	}

	/** The floating preview's place (top-left, in its area) once the user dragged it. */
	previewPos = $state<{ x: number; y: number } | null>(null);

	/** The big tile and the thumbnails. */
	get layout() {
		const cur = this.current;
		return arrangeTiles(this.tiles, cur && this.engine ? this.engine.active(cur.channel) : null, this.focusId);
	}

	/** Focus a tile (it gets the big place and the best layer), or let go of it. */
	focus(id: string) {
		this.focusId = this.focusId === id ? null : id;
		this.resubscribe();
	}

	/** The grid says how wide a tile is shown and whether it is on screen. */
	report(id: string, width: number, visible: boolean) {
		this.sizes[id] = { width, visible };
		this.resubscribe();
	}

	private resubscribe() {
		const e = this.engine;
		if (!e || !this.current) return;
		const choices = layerChoices(this.tiles, this.sizes, this.focusId);
		const key = choices.map((c) => `${c.mid}=${c.layer}`).join(',');
		if (key === this.lastChoices) return;
		this.lastChoices = key;
		if (choices.length > 0) e.subscribe(choices);
	}

	membersIn(channel: string): RoomMember[] {
		void this.tick;
		const e = this.get();
		if (!e) return [];
		const own = e.own();
		return roomMembers(e.room(channel), e.speaking(channel), this.nameOf, {
			own: own?.channel_id === channel ? own.connection_id : undefined,
			ownSpeaking: e.localSpeaking?.() ?? false,
			unverified: e.unverified?.() ?? []
		});
	}

	/** The media of this connection failed the source check repeatedly (§6.5). */
	isUnverified(connectionId: string): boolean {
		void this.tick;
		return this.get()?.unverified?.().includes(connectionId) ?? false;
	}

	busy(channel: string): boolean {
		void this.tick;
		return (this.get()?.busyRooms() ?? []).includes(channel);
	}

	async join(channel: string, ring = false) {
		const e = this.get();
		if (!e) return;
		if (this.current?.channel === channel) return;
		this.error = null;
		const why = e.unsupported?.() ?? null;
		if (why) {
			this.error = why;
			return;
		}
		// The number is taken before any wait and checked after it: the last room clicked wins.
		const seq = ++this.joinSeq;
		try {
			if (this.current) {
				await this.leaveCall();
				if (seq !== this.joinSeq) return;
			}
			this.left = false;
			this.mutedBeforeDeaf = false;
			this.current = { channel, phase: 'connecting', text: phaseText('connecting'), muted: false, deafened: false, selfMute: false, selfDeaf: false, serverMuted: false, camera: false, screen: false };
			this.joining = true;
			await e.join(channel, { selfMute: false, selfDeaf: false, ...(ring ? { ring: true } : {}) });
			// Left, or another room chosen, meanwhile: that join owns the state now.
			if (seq !== this.joinSeq) return;
			this.joining = false;
			this.refresh();
		} catch (err) {
			if (seq !== this.joinSeq) return;
			this.joining = false;
			this.current = null;
			this.error = message(err);
		}
	}

	async leave() {
		this.joinSeq++;
		await this.leaveCall();
	}

	/** Leaves without taking a new join number (a join that waits for this leave keeps its own). */
	private async leaveCall() {
		const e = this.engine;
		this.left = true;
		this.joining = false;
		this.current = null;
		this.tiles = [];
		this.sizes = {};
		this.lastChoices = '';
		this.focusId = null;
		await e?.leave().catch(() => {});
		this.tick++;
	}

	private async self(mute: boolean, deaf: boolean) {
		const cur = this.current;
		if (!cur || !this.engine) return;
		try {
			await this.engine.setSelf(cur.channel, mute, deaf);
		} catch (err) {
			this.error = message(err);
		}
		// A request that failed still muted the microphone: the panel shows it.
		this.refresh();
	}

	async toggleMute() {
		const cur = this.current;
		if (!cur) return;
		// From the user's own choice alone. Deafening is part of muting: unmuting while self-deafened ends
		// the deafening. A moderator's flags are only shown.
		await this.self(!cur.selfMute, false);
	}

	async toggleDeafen() {
		const cur = this.current;
		if (!cur) return;
		if (cur.selfDeaf) {
			await this.self(this.mutedBeforeDeaf, false);
		} else {
			this.mutedBeforeDeaf = cur.selfMute;
			await this.self(true, true);
		}
	}

	async toggleCamera() {
		const cur = this.current;
		// No connection while the client library joins again: nothing to send a picture on.
		if (!cur || !this.engine || (this.engine.call && !this.engine.own())) return;
		try {
			await this.engine.setCamera(!cur.camera);
			this.refresh();
		} catch (err) {
			this.error = message(err);
		}
	}

	async toggleScreen() {
		const cur = this.current;
		// No connection while the client library joins again: nothing to send a picture on.
		if (!cur || !this.engine || (this.engine.call && !this.engine.own())) return;
		try {
			await this.engine.setScreen(!cur.screen);
			this.refresh();
		} catch (err) {
			this.error = message(err);
		}
	}

	/** Who `fid` is in the voice rooms of a community, and what `perms` let the user do to them. */
	subjectOf(fid: string, me: string, voiceChannels: { id: string; name: string }[], perms: { muteMembers?: boolean; deafenMembers?: boolean; moveMembers?: boolean }): VoiceSubject {
		void this.tick;
		const e = this.get();
		const here = voiceChannels.find((c) => e?.room(c.id).some((s) => s.fid === fid));
		const state = here ? e?.room(here.id).find((s) => s.fid === fid) : undefined;
		return {
			inRoom: here?.id ?? null,
			isMe: fid === me,
			mute: !!perms.muteMembers,
			deafen: !!perms.deafenMembers,
			move: !!perms.moveMembers,
			serverMuted: !!state?.server_mute,
			serverDeaf: !!state?.server_deaf,
			others: voiceChannels
		};
	}

	/** Runs a moderator line of the member menu. */
	async moderate(s: VoiceSubject, item: VoiceItem, fid: string) {
		const e = this.get();
		if (!e || !s.inRoom) return;
		try {
			switch (item.kind) {
				case 'mute':
					await e.moderate(s.inRoom, fid, { server_mute: !s.serverMuted });
					break;
				case 'deafen':
					await e.moderate(s.inRoom, fid, { server_deaf: !s.serverDeaf });
					break;
				case 'move':
					await e.move(s.inRoom, fid, item.to);
					break;
				case 'disconnect':
					await e.disconnect(s.inRoom, fid);
					break;
			}
		} catch (err) {
			this.error = message(err);
		}
	}

	async loadDevices() {
		this.devices = (await this.get()?.devices()) ?? null;
	}

	async chooseDevice(kind: 'mic' | 'camera' | 'speaker', id: string) {
		try {
			await this.get()?.setDevice(kind, id);
			await this.loadDevices();
		} catch (err) {
			this.error = message(err);
		}
	}
}
