// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The page's voice state (harmony-voice §2): the rooms shown in the channel list, the call this
 * device is in and its panel (mute, deafen, camera, screen, leave). The media itself is the
 * `VoiceEngine`'s; the state here is read from it whenever it says something changed. */

import { plainText } from '../logic/errors';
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
	/** This device rang somebody in a conversation, and nobody else has been in the call yet. */
	calling: boolean;
}

/** How long one who left a call between two has to show up again before it is ended: what is
 * told after a break may be old news. */
const LEFT_MS = 1000;
/** A call between two that nobody else came into is given up after this: longer than the host
 * rings (60 s), for one it never rang (who blocked the caller) or whose answer was not heard. */
const UNANSWERED_MS = 65_000;

const message = plainText;

export class VoiceUi {
	/** The call this device is in, null when not in one. */
	current = $state<Call | null>(null);
	error = $state<string | null>(null);
	/** Why a call ended, to be read wherever one is by then. */
	notice = $state<{ channel: string; text: string } | null>(null);
	/** The connections of others this call has had. */
	private others = new Set<string>();
	/** The calls that were ended here: what is still told about them does not count. */
	private over = new Set<string>();
	/** The group call this device started and nobody else has been in yet: its id once heard of,
	 * and whether the ringing has stopped. */
	private lonely: { channel: string; id: string | null; waiting: boolean } | null = null;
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
		private nameOf: (fid: string, channel: string) => string,
		private meOf: () => string = () => '',
		/** Who is blocked: their calls do not ring (empty while the list is not known). */
		private blockedOf: () => readonly string[] = () => [],
		/** The conversation a call is in (not a voice channel's): a group or two people, and its title. */
		private dmOf: (channel: string) => { group: boolean; name: string } | undefined = () => undefined
	) {}

	dismissNotice() {
		this.notice = null;
	}

	/** Ends the call from here, and says why. */
	private end(channel: string, text: string) {
		const call = this.engine?.dmCalls?.().find((c) => c.channel_id === channel);
		if (call) this.over.add(call.id);
		this.notice = { channel, text };
		void this.leave();
	}

	/** A group's call stays open when the ringing stops, waiting for others. */
	private ringingOf(call: CallInfo) {
		const lonely = this.lonely;
		const cur = this.current;
		if (!lonely || !cur?.calling || lonely.channel !== call.channel_id || cur.channel !== call.channel_id) return;
		if (call.started_by !== this.meOf() || this.engine?.dmCalls?.().find((c) => c.channel_id === cur.channel)?.id !== call.id) return;
		lonely.id = call.id;
		lonely.waiting = call.ringing.length === 0;
		this.current = { ...cur, text: this.textOf(cur.channel, cur.phase, true) };
	}

	/** The host ended a group call: said when the ringing was over and nobody had come. */
	private unansweredGroup(call: CallInfo) {
		const lonely = this.lonely;
		if (!lonely || lonely.id !== call.id) return;
		this.lonely = null;
		const me = this.meOf();
		if (lonely.waiting && call.joined.every((f) => f === me)) this.notice = { channel: call.channel_id, text: 'Nobody answered.' };
	}

	/** Declined or not answered: the caller of a call between two does not stay in it alone. */
	private unanswered(call: CallInfo) {
		const cur = this.current;
		if (!cur?.calling || cur.channel !== call.channel_id) return;
		const dm = this.dmOf(cur.channel);
		const me = this.meOf();
		if (!dm || dm.group || call.started_by !== me || call.ringing.length > 0 || this.over.has(call.id)) return;
		const live = this.engine?.dmCalls?.().find((c) => c.channel_id === cur.channel);
		if (live && live.id !== call.id) return;
		const declined = call.declined.some((f) => f !== me);
		if (!declined && !call.missed.some((f) => f !== me)) return;
		this.over.add(call.id);
		this.end(cur.channel, `${dm.name} ${declined ? 'declined the call' : 'did not answer'}.`);
	}

	/** When the ring is over and this device is still alone: ends a call between two, and says of a
	 * group's (where nothing was heard of the ringing) that it waits. */
	private giveUp(channel: string, seq: number) {
		const dm = this.dmOf(channel);
		if (!dm) return;
		setTimeout(() => {
			const cur = this.current;
			if (seq !== this.joinSeq || !cur?.calling) return;
			if (!dm.group) return this.end(channel, `${dm.name} did not answer.`);
			if (!this.lonely) return;
			this.lonely.id ??= this.engine?.dmCalls?.().find((c) => c.channel_id === channel)?.id ?? null;
			this.lonely.waiting = true;
			this.current = { ...cur, text: this.textOf(channel, cur.phase, true) };
		}, UNANSWERED_MS);
	}

	/** The other one of a call between two left it, or joined another call elsewhere (`replaced`;
	 * a lost connection is waited for). Joining this one again looks the same, hence the wait. */
	private gone(e: Extract<CallEvent, { type: 'left' }>) {
		const cur = this.current;
		if ((e.reason !== 'left' && e.reason !== 'replaced') || !cur || cur.channel !== e.channelId || e.fid === this.meOf() || !this.others.has(e.connectionId)) return;
		const dm = this.dmOf(cur.channel);
		if (!dm || dm.group) return;
		const seq = this.joinSeq;
		setTimeout(() => {
			if (seq !== this.joinSeq || this.current?.channel !== e.channelId) return;
			if (this.engine?.room(e.channelId).some((s) => s.fid === e.fid)) return;
			this.end(e.channelId, `${dm.name} left the call.`);
		}, LEFT_MS);
	}

	/** What the panel says: who is being called, else how the connection is. */
	private textOf(channel: string, phase: CallPhase, calling: boolean): string {
		if (!calling || (phase !== 'connecting' && phase !== 'connected')) return phaseText(phase);
		const dm = this.dmOf(channel);
		if (dm && !dm.group) return `Calling ${dm.name}...`;
		return this.lonely?.channel === channel && this.lonely.waiting ? 'Waiting for others' : 'Calling...';
	}

	/** The backend has voice (a browser build with the client library). */
	get supported(): boolean {
		return !!this.get();
	}
	/** The lists of records asked for, with what came by event meanwhile. */
	private loading = new Set<{ channel: string; came: CallInfo[] }>();

	private onCall(e: CallEvent) {
		if (e.type === 'left') return this.gone(e);
		if (e.type === 'changed' && e.name !== 'call.end') {
			this.unanswered(e.call);
			this.ringingOf(e.call);
		} else if (e.type === 'changed') this.unansweredGroup(e.call);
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
			cur = { channel: held.channel, phase: 'connecting', text: phaseText('connecting'), muted: false, deafened: false, selfMute: false, selfDeaf: false, serverMuted: false, camera: false, screen: false, calling: false };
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
		const channel = call?.channel ?? own?.channel_id ?? cur.channel;
		const me = this.meOf();
		const others = e.room(channel).filter((s) => s.fid !== me);
		for (const s of others) this.others.add(s.connection_id);
		const joined = e.dmCalls?.().some((c) => c.channel_id === channel && !this.over.has(c.id) && c.joined.some((f) => f !== me));
		const calling = cur.calling && others.length === 0 && !joined;
		if ((others.length > 0 || joined) && this.lonely?.channel === channel) this.lonely = null;
		this.current = {
			...cur,
			channel,
			phase,
			calling,
			text: this.textOf(channel, phase, calling),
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
		return roomMembers(e.room(channel), e.speaking(channel), (fid) => this.nameOf(fid, channel), {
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
		this.notice = null;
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
			this.others.clear();
			const calling = ring && !!this.dmOf(channel);
			if (calling && this.dmOf(channel)?.group) this.lonely = { channel, id: null, waiting: false };
			this.current = { channel, phase: 'connecting', calling, text: this.textOf(channel, 'connecting', calling), muted: false, deafened: false, selfMute: false, selfDeaf: false, serverMuted: false, camera: false, screen: false };
			this.joining = true;
			await e.join(channel, { selfMute: false, selfDeaf: false, ...(ring ? { ring: true } : {}) });
			// Left, or another room chosen, meanwhile: that join owns the state now.
			if (seq !== this.joinSeq) return;
			this.joining = false;
			this.refresh();
			if (calling) this.giveUp(channel, seq);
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
		this.lonely = null;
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
