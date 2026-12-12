// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The rail arrangement as the provider's space list stores it (spec §5.2): a `folder` space per
// folder, and a `folder` field on the community spaces inside it. Port of the desktop's
// `real/rail.rs`: pure mappings.
import type { Id, RailEntry } from './types';
import type { Space } from './wasm-api';

/** `#rrggbb` for a colour. */
export function hex(color: [number, number, number]): string {
	return '#' + color.map((n) => n.toString(16).padStart(2, '0')).join('');
}

/** The colour of a `#rrggbb` string. */
export function parseHex(text: string): [number, number, number] | null {
	if (!/^#[0-9a-fA-F]{6}$/.test(text)) return null;
	const n = parseInt(text.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const order = (a: Space, b: Space) => a.position - b.position || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** The arrangement a space list describes. Communities that have no space are not in it. */
export function layout(list: Space[]): RailEntry[] {
	const folders = list.filter((s) => s.kind === 'folder').sort(order);
	const communities = list.filter((s) => s.kind === 'community').sort(order);
	const known = (f: string) => folders.some((s) => s.id === f);
	// Top level: folders and loose communities, by position.
	const top: [Space, RailEntry][] = [];
	for (const f of folders) {
		top.push([
			f,
			{
				folder: {
					id: f.id,
					name: f.name ?? null,
					color: f.color && parseHex(f.color) ? f.color : null,
					communities: communities.filter((c) => c.folder === f.id).map((c) => c.id)
				}
			}
		]);
	}
	for (const c of communities) if (!c.folder || !known(c.folder)) top.push([c, { community: c.id }]);
	return top.sort((a, b) => order(a[0], b[0])).map(([, e]) => e);
}

/** The spaces for an arrangement. `hostOf` says which host keeps a community. */
export function spaces(entries: RailEntry[], hostOf: (c: Id) => string): Space[] {
	const community = (c: Id, position: number, folder?: Id): Space => {
		const host = hostOf(c);
		const s: Space = { key: `${host}/${c}`, host, kind: 'community', id: c, position };
		if (folder) s.folder = folder;
		return s;
	};
	const out: Space[] = [];
	entries.forEach((e, i) => {
		if ('community' in e) {
			out.push(community(e.community, i));
			return;
		}
		const f = e.folder;
		const s: Space = { key: `folder/${f.id}`, host: '', kind: 'folder', id: f.id, position: i };
		if (f.name) s.name = f.name;
		if (f.color) s.color = f.color;
		out.push(s);
		f.communities.forEach((c, j) => out.push(community(c, j, f.id)));
	});
	return out;
}

/** The pinned channels of each community (v0.2), as the space list has them. */
export function pins(list: Space[]): Record<Id, Id[]> {
	return Object.fromEntries(list.filter((s) => s.kind === 'community' && s.pinned?.length).map((s) => [s.id, [...s.pinned!]]));
}

/** Gives the spaces of a new arrangement the pins the current list has: the arrangement does
 * not know them, and `PUT` replaces the whole space. */
export function keepPins(wanted: Space[], current: Space[]) {
	for (const space of wanted) {
		if (space.kind !== 'community') continue;
		const old = current.find((c) => c.key === space.key);
		if (old?.pinned) space.pinned = [...old.pinned];
	}
}
