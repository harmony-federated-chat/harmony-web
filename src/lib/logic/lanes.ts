// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The lanes beside the conversation: the thread lane (the channel's thread list, or the open
// thread), pinned messages and the member list. Port of the desktop's `lanes.rs`. Pure state:
// which lanes are open, in what order, which the user collapsed, which was used last, and (from
// the width) which must be shown as a strip to leave the chat room. Remembered per channel.

/** A lane: `extra:N` is another conversation beside the main chat (see `extras.ts`). */
export type Lane = 'threads' | 'pins' | 'members' | `extra:${number}`;

export const extraLane = (id: number): Lane => `extra:${id}`;

/** The id of an extra chat lane. */
export function extraId(lane: Lane): number | undefined {
	return lane.startsWith('extra:') ? Number(lane.slice(6)) : undefined;
}

/** The width of an extra chat lane when expanded. */
export const EXTRA_WIDTH = 380;

/** The width of the lane when expanded. */
export function defaultWidth(lane: Lane): number {
	if (lane === 'threads') return 320;
	if (lane === 'pins') return 300;
	if (lane === 'members') return 220;
	return EXTRA_WIDTH;
}

/**
 * Where it sits in the row: side lanes, then the extra chats, and the member list always
 * rightmost.
 */
function rank(lane: Lane): number {
	if (lane === 'threads' || lane === 'pins') return 0;
	if (lane === 'members') return 2;
	return 1;
}

/** The narrowest and widest a lane can be dragged. */
export const MIN_WIDTH = 200;
export const MAX_WIDTH = 600;
/** The width of a collapsed lane. */
export const STRIP = 36;
/** The width of the column with the "+" at the end of the lane row. */
export const ADD_W = 30;
/** What the server rail (72), the channel list (248) and the "+" column take of the window. */
export const CHROME = 320 + ADD_W;
/** The chat never gets narrower than this because of lanes. */
export const MIN_CHAT = 420;
/** How far a strip's edge must be pulled left before the lane unfolds (less is a click). */
export const UNFOLD_PULL = 12;

/** The width the lanes and the chat share, in a window `window` wide. */
export const room = (window: number): number => window - CHROME;

/** The widths the user dragged the lanes to (none: the default), the same in every channel. */
export class Widths {
	private by: Record<string, number> = {};

	of(lane: Lane): number | undefined {
		return this.by[lane];
	}

	set(lane: Lane, w: number | undefined) {
		if (w === undefined) delete this.by[lane];
		else this.by[lane] = w;
	}

	clone(): Widths {
		return Widths.from(this.toJSON());
	}

	toJSON(): Record<string, number> {
		return { ...this.by };
	}

	static from(v: unknown): Widths {
		const w = new Widths();
		if (v && typeof v === 'object') {
			for (const [k, n] of Object.entries(v)) if (typeof n === 'number') w.by[k] = n;
		}
		return w;
	}
}

/** A drag of a lane's left edge: where the pointer was pressed and how wide the lane was. */
export class LaneDrag {
	/** The width at the last move. */
	last: number;
	/** The drag started on a collapsed lane's strip; it unfolds once pulled `UNFOLD_PULL` left. */
	folded = false;
	/** Where the lane row ends. It stays put while lanes fold and unfold. */
	end: number;
	private origin: number;
	private start: number;

	constructor(
		readonly lane: Lane,
		x: number,
		width: number
	) {
		this.origin = x;
		this.start = width;
		this.last = width;
		this.end = x + width;
	}

	/** The width with the pointer at `x` (the lane grows as the edge moves left), unclamped. */
	widthAt(x: number): number {
		return this.start + this.origin - x;
	}
}

/** What kind of conversation the lanes sit beside: it decides which lanes can be added. */
export type Ctx = 'text' | 'forum' | 'dm' | 'group';

/** The lanes the "+" menu lists, in menu order: those not open (a folded lane is open). */
export function addable(lanes: Lanes, ctx: Ctx): Lane[] {
	const offered: Lane[] =
		ctx === 'text' ? ['pins', 'threads', 'members'] : ctx === 'dm' ? ['pins'] : ['pins', 'members'];
	return offered.filter((l) => !lanes.isOpen(l));
}

/** Whether the "+" shows the dot: a thread has news and its lane is not open to show it. */
export function plusDot(lanes: Lanes, ctx: Ctx, unreadThreads: number): boolean {
	return unreadThreads > 0 && addable(lanes, ctx).includes('threads');
}

interface Slot {
	lane: Lane;
	/** The user collapsed it (kept until they expand it). */
	collapsed: boolean;
	/** When it was last opened, expanded or focused (higher is newer). */
	used: number;
}

/** A lane as drawn. */
export interface Placed {
	lane: Lane;
	/** Drawn as a strip. */
	collapsed: boolean;
	/** Collapsed for lack of room, not by the user: it comes back when the window grows. */
	auto: boolean;
}

/** The open lanes, left to right (the member list is always last). */
export class Lanes {
	private slots: Slot[] = [{ lane: 'members', collapsed: false, used: 0 }];
	private tick = 0;
	/** Kept in `Memory`, not per channel. */
	widths = new Widths();
	/** A lane this conversation has no use for: it stays open, but is not drawn. */
	hidden?: Lane;

	/** Only the member list, with the dragged widths. */
	static withWidths(widths: Widths): Lanes {
		const l = new Lanes();
		l.widths = widths;
		return l;
	}

	clone(): Lanes {
		const l = new Lanes();
		l.slots = this.slots.map((s) => ({ ...s }));
		l.tick = this.tick;
		l.widths = this.widths.clone();
		return l;
	}

	isOpen(lane: Lane): boolean {
		return this.slots.some((s) => s.lane === lane);
	}

	/** The width of the lane when expanded: dragged, or the default. */
	width(lane: Lane): number {
		return this.widths.of(lane) ?? defaultWidth(lane);
	}

	private drawnWidth(p: Placed): number {
		return p.collapsed ? STRIP : this.width(p.lane);
	}

	/**
	 * Sets the width of an expanded lane, within the limits and leaving the chat `MIN_CHAT` in
	 * `room` (the other lanes keep their drawn width). Returns the width set.
	 */
	resize(lane: Lane, w: number, room: number): number {
		const others = this.layout(room)
			.filter((p) => p.lane !== lane)
			.reduce((n, p) => n + this.drawnWidth(p), 0);
		const max = Math.min(Math.max(room - MIN_CHAT - others, MIN_WIDTH), MAX_WIDTH);
		const clamped = Math.min(Math.max(w, MIN_WIDTH), max);
		this.widths.set(lane, clamped);
		return clamped;
	}

	/** A press on a lane's left edge, open or collapsed. */
	press(lane: Lane, x: number, room: number): LaneDrag {
		const shown = this.isShown(lane, room);
		const width = shown ? this.width(lane) : STRIP;
		const d = new LaneDrag(lane, x, width);
		d.folded = !shown;
		d.end = x + width + this.after(lane, room);
		return d;
	}

	/** How wide the lanes right of `lane` are, as laid out in `room`. */
	private after(lane: Lane, room: number): number {
		const placed = this.layout(room);
		const at = placed.findIndex((p) => p.lane === lane);
		return placed.slice(at + 1).reduce((n, p) => n + this.drawnWidth(p), 0);
	}

	/**
	 * The pointer moved to `x` during the drag `d`: unfold a collapsed lane once pulled far
	 * enough, then resize it.
	 */
	drag(d: LaneDrag, x: number, room: number) {
		if (d.folded) {
			if (d.widthAt(x) < STRIP + UNFOLD_PULL) return;
			d.folded = false;
			this.open(d.lane);
		}
		// Lanes right of this one may fold or unfold as it grows: measure from the row's end.
		const want = d.end - this.after(d.lane, room) - x;
		d.last = this.resize(d.lane, want, room);
	}

	resetWidth(lane: Lane) {
		this.widths.set(lane, undefined);
	}

	/** Open (or expand) the lane and make it the most recently used. */
	open(lane: Lane) {
		const used = ++this.tick;
		const s = this.slots.find((x) => x.lane === lane);
		if (s) {
			s.collapsed = false;
			s.used = used;
			return;
		}
		this.slots.push({ lane, collapsed: false, used });
		this.sort();
	}

	/** The member list stays after the other side lanes, the extra chats between (stable). */
	private sort() {
		this.slots = this.slots
			.map((s, i) => ({ s, i }))
			.sort((a, b) => rank(a.s.lane) - rank(b.s.lane) || a.i - b.i)
			.map((x) => x.s);
	}

	close(lane: Lane) {
		this.slots = this.slots.filter((s) => s.lane !== lane);
		if (extraId(lane) !== undefined) this.widths.set(lane, undefined);
	}

	/** The same lanes without the extra chats (what is remembered per channel). */
	withoutExtras(): Lanes {
		const l = this.clone();
		l.slots = l.slots.filter((s) => extraId(s.lane) === undefined);
		// Opening an extra moves the clock; that is not a change of this channel's lanes.
		l.tick = Math.max(0, ...l.slots.map((s) => s.used));
		return l;
	}

	/** Takes over the extra chats of `other`: they stay when the channel changes. */
	takeExtras(other: Lanes) {
		this.slots = this.slots.filter((s) => extraId(s.lane) === undefined);
		this.slots.push(...other.slots.filter((s) => extraId(s.lane) !== undefined).map((s) => ({ ...s })));
		this.sort();
		this.tick = Math.max(this.tick, other.tick);
	}

	/** The open extra chats, left to right, with whether each was folded by the user. */
	extras(): [number, boolean][] {
		const out: [number, boolean][] = [];
		for (const s of this.slots) {
			const id = extraId(s.lane);
			if (id !== undefined) out.push([id, s.collapsed]);
		}
		return out;
	}

	/** The user collapsed the lane to a strip. */
	collapse(lane: Lane) {
		const s = this.slots.find((x) => x.lane === lane);
		if (s) s.collapsed = true;
	}

	/** Whether the lane is drawn expanded (open, and not folded to a strip) in `width`. */
	isShown(lane: Lane, width: number): boolean {
		return this.layout(width).some((p) => p.lane === lane && !p.collapsed);
	}

	/**
	 * What a header button does in a window `width` wide: open a closed lane, expand a collapsed
	 * one (by the user or for lack of room), close a shown one.
	 */
	toggle(lane: Lane, width: number) {
		if (this.isShown(lane, width)) this.close(lane);
		else this.open(lane);
	}

	/**
	 * The lanes as drawn in a window `width` wide. The chat keeps `MIN_CHAT`: lanes the user did
	 * not collapse are expanded newest first while they fit, the rest become strips (`auto`).
	 * The newest one is always expanded.
	 */
	layout(width: number): Placed[] {
		const slots = this.slots.filter((s) => s.lane !== this.hidden);
		// Newest first; the member list loses a tie.
		const byUse = slots
			.filter((s) => !s.collapsed)
			.sort((a, b) => b.used - a.used || Number(a.lane === 'members') - Number(b.lane === 'members'));
		let total = slots.length * STRIP;
		const budget = width - MIN_CHAT;
		const expanded: Lane[] = [];
		for (const [i, s] of byUse.entries()) {
			const more = this.width(s.lane) - STRIP;
			if (i > 0 && total + more > budget) break;
			total += more;
			expanded.push(s.lane);
		}
		return slots.map((s) => {
			const open = expanded.includes(s.lane);
			return { lane: s.lane, collapsed: !open, auto: !open && !s.collapsed };
		});
	}

	/** A forum shows its posts in the main area, so its thread lane exists only for an open post. */
	settle(forum: boolean, threadOpen: boolean) {
		if (forum && !threadOpen) this.close('threads');
	}

	openLanes(): Lane[] {
		return this.slots.map((s) => s.lane);
	}

	toJSON() {
		return { slots: this.slots, tick: this.tick };
	}

	static from(v: unknown): Lanes {
		const l = new Lanes();
		const o = v as { slots?: unknown; tick?: unknown } | null;
		if (o && Array.isArray(o.slots)) {
			l.slots = o.slots.filter(
				(s): s is Slot => !!s && typeof s.lane === 'string' && typeof s.used === 'number'
			).map((s) => ({ lane: s.lane, collapsed: !!s.collapsed, used: s.used }));
			l.tick = typeof o.tick === 'number' ? o.tick : 0;
		}
		return l;
	}
}

/** An extra chat lane as saved: which conversation, and whether it was folded. */
export interface SavedExtra {
	id: number;
	/** The community of a channel; none for a DM. */
	community: string | null;
	channel: string;
	collapsed: boolean;
}

/** The lanes of every channel the user opened lanes in. */
export class Memory {
	private byChannel: Record<string, Lanes> = {};
	/** The dragged lane widths, the same in every channel. */
	widths = new Widths();
	/** The extra chats that were open, left to right, restored on start. */
	extras: SavedExtra[] = [];

	/** Returns whether anything changed (and so needs saving). */
	remember(channel: string, lanes: Lanes): boolean {
		const next = lanes.withoutExtras();
		const old = this.byChannel[channel];
		if (old && JSON.stringify(old) === JSON.stringify(next)) return false;
		this.byChannel[channel] = next;
		return true;
	}

	/**
	 * The lanes to show in `channel`: what was left there, or for a new channel the member list
	 * as it is now and nothing else.
	 */
	restore(channel: string, current: Lanes): Lanes {
		const old = this.byChannel[channel];
		if (old) {
			const l = old.clone();
			l.widths = current.widths.clone();
			l.takeExtras(current);
			return l;
		}
		const l = current.clone();
		l.close('threads');
		l.close('pins');
		return l;
	}

	toJSON() {
		return { by_channel: this.byChannel, widths: this.widths, extras: this.extras };
	}

	static from(v: unknown): Memory {
		const m = new Memory();
		const o = v as { by_channel?: Record<string, unknown>; widths?: unknown; extras?: unknown } | null;
		if (!o || typeof o !== 'object') return m;
		for (const [k, l] of Object.entries(o.by_channel ?? {})) m.byChannel[k] = Lanes.from(l);
		m.widths = Widths.from(o.widths);
		if (Array.isArray(o.extras)) {
			m.extras = o.extras.filter((e) => e && typeof e.id === 'number' && typeof e.channel === 'string');
		}
		return m;
	}
}
