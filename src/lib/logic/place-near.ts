// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The edges of what was pressed, in the window (as `getBoundingClientRect`). */
export interface Edges {
	left: number;
	top: number;
	right: number;
	bottom: number;
}
interface Size {
	width: number;
	height: number;
}

const GAP = 8;

/** Where a card stands beside what was pressed: to its right, or else its left, and always whole
 * on the screen. `null` when neither side has room: it belongs in the middle then. */
export function placeNear(near: Edges, card: Size, screen: Size): { left: number; top: number } | null {
	const right = near.right + GAP;
	const left = near.left - GAP - card.width;
	const x = right + card.width + GAP <= screen.width ? right : left >= GAP ? left : null;
	if (x === null) return null;
	return { left: x, top: Math.max(GAP, Math.min(near.top, screen.height - GAP - card.height)) };
}
