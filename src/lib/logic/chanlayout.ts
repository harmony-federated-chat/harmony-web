// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Channel management (harmony-chat §5.5), ported from the desktop's `chanlayout.rs`: moving
 * channels and categories around. Pure functions on the list the sidebar shows; they return the
 * new list (or `null` when nothing changes) and the positions to send to the host.
 *
 * The list has an optional first group with the id `-` ({@link NO_CATEGORY}) for channels
 * without a category, then the real categories in order. The web drags with HTML5 drag and
 * drop, so the desktop's pointer-threshold `ChanDrag` is not ported. */

import type { Placement } from '../backend/types';

export const NO_CATEGORY = '-';

export interface Chan {
	id: string;
	name: string;
}

export interface Group<C extends Chan = Chan> {
	id: string;
	name: string;
	channels: C[];
}

export type Step = 'up' | 'down';
export type Half = 'upper' | 'lower';

/** What is being dragged. */
export type DragItem = { channel: string } | { category: string } | { voice: string };
/** A row of the sidebar the pointer can be over while dragging. */
export type DragRow = { channel: string; in: string } | { header: string } | { voice: string };
/** Where a drop would land. */
export type DropAt = { channel: string; half: Half } | { top: string } | { category: string; half: Half };

const isLoose = (c: Group) => c.id === NO_CATEGORY;
const clone = <C extends Chan>(cats: Group<C>[]): Group<C>[] => cats.map((c) => ({ ...c, channels: [...c.channels] }));
const same = (a: Group[], b: Group[]) =>
	a.length === b.length && a.every((c, i) => c.id === b[i].id && c.channels.length === b[i].channels.length && c.channels.every((x, j) => x.id === b[i].channels[j].id));
const dropEmptyLoose = <C extends Chan>(out: Group<C>[]) => out.filter((c) => !isLoose(c) || c.channels.length > 0);
const loose = <C extends Chan>(channels: C[]): Group<C> => ({ id: NO_CATEGORY, name: 'Channels', channels });

function stepIndex(i: number, len: number, step: Step): number | null {
	const j = step === 'up' ? i - 1 : i + 1;
	return j >= 0 && j < len ? j : null;
}

/** Moves a channel one place up or down inside its category; `null` at the edge or unknown. */
export function moveChannel<C extends Chan>(cats: Group<C>[], id: string, step: Step): Group<C>[] | null {
	const out = clone(cats);
	const cat = out.find((c) => c.channels.some((x) => x.id === id));
	if (!cat) return null;
	const i = cat.channels.findIndex((x) => x.id === id);
	const j = stepIndex(i, cat.channels.length, step);
	if (j === null) return null;
	[cat.channels[i], cat.channels[j]] = [cat.channels[j], cat.channels[i]];
	return out;
}

/** Moves a channel to the end of another category (`-` for none); `null` if it is already there
 * or unknown. */
export function moveChannelTo<C extends Chan>(cats: Group<C>[], id: string, target: string): Group<C>[] | null {
	const from = cats.findIndex((c) => c.channels.some((x) => x.id === id));
	if (from < 0 || cats[from].id === target) return null;
	if (target !== NO_CATEGORY && !cats.some((c) => c.id === target)) return null;
	const out = clone(cats);
	const i = out[from].channels.findIndex((x) => x.id === id);
	const [moved] = out[from].channels.splice(i, 1);
	const to = out.find((c) => c.id === target);
	if (to) to.channels.push(moved);
	else out.unshift(loose([moved]));
	return dropEmptyLoose(out);
}

/** Moves a category one place up or down among the categories; `null` at the edge or for the
 * group without a category. */
export function moveCategory<C extends Chan>(cats: Group<C>[], id: string, step: Step): Group<C>[] | null {
	if (id === NO_CATEGORY) return null;
	const out = clone(cats);
	const real = out.map((_, i) => i).filter((i) => !isLoose(out[i]));
	const k = real.findIndex((i) => out[i].id === id);
	if (k < 0) return null;
	const j = stepIndex(k, real.length, step);
	if (j === null) return null;
	[out[real[k]], out[real[j]]] = [out[real[j]], out[real[k]]];
	return out;
}

/** Where a drop of `item` would land with the pointer in `half` of `row`; `null` if nowhere. */
export function dropAt(cats: Group[], item: DragItem, row: DragRow, half: Half): DropAt | null {
	// The voice channels are a list of their own: they move among themselves, nothing else does.
	if ('voice' in item) return 'voice' in row ? { channel: row.voice, half } : null;
	if ('voice' in row) return null;
	if ('category' in item) {
		if (item.category === NO_CATEGORY) return null;
		const c = 'header' in row ? row.header : row.in;
		return c === NO_CATEGORY ? null : { category: c, half };
	}
	if ('channel' in row) return { channel: row.channel, half };
	const firstReal = cats.find((c) => !isLoose(c));
	const noGroup = !cats.some(isLoose);
	if (half === 'upper' && noGroup && firstReal?.id === row.header) return { top: NO_CATEGORY };
	return { top: row.header };
}

/** The list after a channel is dropped at `at`; `null` if nothing changes. */
export function dropChannel<C extends Chan>(cats: Group<C>[], id: string, at: DropAt): Group<C>[] | null {
	const from = cats.findIndex((c) => c.channels.some((x) => x.id === id));
	if (from < 0) return null;
	const out = clone(cats);
	const i = out[from].channels.findIndex((x) => x.id === id);
	const [moved] = out[from].channels.splice(i, 1);
	let to: number;
	let index: number;
	if ('channel' in at) {
		if (at.channel === id) return null;
		to = out.findIndex((c) => c.channels.some((x) => x.id === at.channel));
		if (to < 0) return null;
		index = out[to].channels.findIndex((x) => x.id === at.channel) + (at.half === 'lower' ? 1 : 0);
	} else if ('top' in at) {
		to = out.findIndex((c) => c.id === at.top);
		index = 0;
		if (to < 0) {
			if (at.top !== NO_CATEGORY) return null;
			out.unshift(loose([]));
			to = 0;
		}
	} else return null;
	out[to].channels.splice(index, 0, moved);
	const result = dropEmptyLoose(out);
	return same(result, cats) ? null : result;
}

/** The voice list after `id` is dropped at `at`; `null` if nothing changes. */
export function dropVoice<C extends Chan>(voice: C[], id: string, at: DropAt): C[] | null {
	return dropChannel([loose(voice)], id, at)?.[0].channels ?? null;
}

/** The list after a category is dropped at `at`; `null` if nothing changes. */
export function dropCategory<C extends Chan>(cats: Group<C>[], id: string, at: DropAt): Group<C>[] | null {
	if (!('category' in at)) return null;
	if (id === NO_CATEGORY || at.category === id) return null;
	const out = clone(cats);
	const from = out.findIndex((c) => c.id === id);
	if (from < 0) return null;
	const [moved] = out.splice(from, 1);
	const to = out.findIndex((c) => c.id === at.category);
	if (to < 0) return null;
	out.splice(to + (at.half === 'lower' ? 1 : 0), 0, moved);
	return same(out, cats) ? null : out;
}

/** The list after a category was deleted: its channels move to the front group without a
 * category; `null` if unknown. */
export function removeCategory<C extends Chan>(cats: Group<C>[], id: string): Group<C>[] | null {
	const i = cats.findIndex((c) => c.id === id && !isLoose(c));
	if (i < 0) return null;
	const out = clone(cats);
	const [gone] = out.splice(i, 1);
	if (gone.channels.length) {
		const l = out.find(isLoose);
		if (l) l.channels.push(...gone.channels);
		else out.unshift(loose(gone.channels));
	}
	return out;
}

/** The list after a channel was deleted. */
export function removeChannel<C extends Chan>(cats: Group<C>[], id: string): Group<C>[] {
	return dropEmptyLoose(cats.map((c) => ({ ...c, channels: c.channels.filter((x) => x.id !== id) })));
}

/** The positions that give the list its order. Channels without a category come first (0, 1, ...),
 * the categories follow after them, and the channels of a category count from 0 inside it.
 * Categories and loose channels share their position space on the host. */
export function layout(cats: Group[]): Placement[] {
	const out: Placement[] = [];
	let next = 0;
	for (const c of cats.filter(isLoose))
		for (const ch of c.channels) out.push({ id: ch.id, position: next++, parent: null });
	for (const c of cats.filter((c) => !isLoose(c))) {
		out.push({ id: c.id, position: next++, parent: null });
		c.channels.forEach((ch, i) => out.push({ id: ch.id, position: i, parent: c.id }));
	}
	return out;
}

/** Rebuilds the list from placements (the mock host does this). Unknown ids are ignored; a
 * channel or category that is not mentioned keeps its place at the end. */
export function apply<C extends Chan>(cats: Group<C>[], placements: Placement[]): Group<C>[] {
	const all = cats.flatMap((c) => c.channels);
	const pos = (id: string) => placements.find((p) => p.id === id);
	const at = (id: string) => pos(id)?.position ?? Number.MAX_SAFE_INTEGER;
	const real = cats.filter((c) => !isLoose(c)).sort((a, b) => at(a.id) - at(b.id));
	const members = (parent: string | null): C[] =>
		all
			.filter((ch) => {
				const p = pos(ch.id);
				if (p) return p.parent === parent;
				// Not mentioned: stays where it was.
				return cats.some((c) => c.channels.some((x) => x.id === ch.id) && (isLoose(c) ? parent === null : parent === c.id));
			})
			.sort((a, b) => at(a.id) - at(b.id));
	const out: Group<C>[] = [];
	const first = members(null);
	if (first.length) out.push(loose(first));
	for (const c of real) out.push({ id: c.id, name: c.name, channels: members(c.id) });
	return out;
}

interface Structure {
	categories: { id: string; name: string; position: number }[];
	channels: { id: string; name: string; categoryId: string | null; position: number }[];
}

/** The sidebar's list for a community: the group without a category (when there are such
 * channels), then the categories, each with its channels in order. */
export function groupsOf<S extends Structure>(s: S): Group<S['channels'][number]>[] {
	const byPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
	const out: Group<S['channels'][number]>[] = [];
	const free = s.channels.filter((c) => !c.categoryId).sort(byPos);
	if (free.length) out.push(loose(free));
	for (const cat of [...s.categories].sort(byPos))
		out.push({ id: cat.id, name: cat.name, channels: s.channels.filter((c) => c.categoryId === cat.id).sort(byPos) });
	return out;
}

/** The structure with the positions and categories of `placements` (shown before the host answers). */
export function withPlacements<S extends Structure>(s: S, placements: Placement[]): S {
	const at = (id: string) => placements.find((p) => p.id === id);
	return {
		...s,
		categories: s.categories.map((c) => ({ ...c, position: at(c.id)?.position ?? c.position })),
		channels: s.channels.map((c) => {
			const p = at(c.id);
			return p ? { ...c, position: p.position, categoryId: p.parent } : c;
		})
	};
}
