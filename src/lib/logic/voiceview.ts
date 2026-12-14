// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The voice view (V1o): a voice channel's own page, and the floating preview shown over any
 * other page while in a call. Pure choices; the components draw them. */

import { arrangeTiles } from './voice';
import { dmPath, channelPath } from './routes';

/** Where the call of `channel` is shown big: the voice channel's page, or the DM's page with `?call=1`. */
export function callViewPath(channel: string, structure: Record<string, { voice?: { id: string }[] }>, isDm: (id: string) => boolean): string | null {
	for (const [community, s] of Object.entries(structure)) if (s.voice?.some((v) => v.id === channel)) return channelPath(community, channel);
	if (isDm(channel)) return `${dmPath(channel)}?call=1`;
	return null;
}

/** Whether the page being shown is the call's own view. */
export function isViewing(pathname: string, search: string, viewPath: string | null): boolean {
	if (!viewPath) return false;
	const [p, q] = viewPath.split('?');
	return pathname === p && (!q || search.replace(/^\?/, '').split('&').includes(q));
}

export function previewVisible(s: { inCall: boolean; videoTiles: number; viewing: boolean }): boolean {
	return s.inCall && s.videoTiles > 0 && !s.viewing;
}

export interface StageTile {
	id: string;
	kind: 'camera' | 'screen' | 'avatar';
	connectionId: string;
	fid: string;
}

/** The big item and the strip: pictures as `arrangeTiles` orders them, then an avatar for each
 * participant without a camera picture. With no picture at all the active speaker (else the
 * first participant) is the big avatar. */
export function stageItems(
	tiles: { id: string; kind: 'camera' | 'screen'; connectionId: string; fid: string }[],
	members: { fid: string; connectionId: string }[],
	active: string | null,
	focus: string | null
): { main: StageTile | null; others: StageTile[] } {
	const avatars: StageTile[] = members
		.filter((m) => !tiles.some((t) => t.kind === 'camera' && t.connectionId === m.connectionId))
		.map((m) => ({ id: `avatar:${m.connectionId}`, kind: 'avatar', connectionId: m.connectionId, fid: m.fid }));
	const all: StageTile[] = [...tiles, ...avatars];
	if (tiles.length > 0) {
		const arr = arrangeTiles(tiles, active, focus);
		const byId = new Map(all.map((t) => [t.id, t]));
		const focused = focus && byId.get(focus);
		const main = (focused || byId.get(arr.main ?? '') || null) as StageTile | null;
		return { main, others: all.filter((t) => t !== main) };
	}
	const main = (focus && all.find((t) => t.id === focus)) || all.find((t) => active && t.connectionId === active) || all[0] || null;
	return { main, others: all.filter((t) => t !== main) };
}

/** Keeps a dragged preview inside its area. */
export function clampPreview(p: { x: number; y: number }, size: { w: number; h: number }, area: { w: number; h: number }): { x: number; y: number } {
	return { x: Math.max(0, Math.min(p.x, area.w - size.w)), y: Math.max(0, Math.min(p.y, area.h - size.h)) };
}
