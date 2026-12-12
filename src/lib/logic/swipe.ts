// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Finger swipes on a phone: the drawers open from the screen's edges and close by swiping back.

/** How far (px) a finger must travel sideways to count as a swipe. */
export const MIN_DISTANCE = 60;
/** How close (px) to a screen edge a swipe must start to count as "from the edge". */
export const EDGE = 24;

export interface Point {
	x: number;
	y: number;
}

export interface Swipe {
	dir: 'left' | 'right';
	fromLeftEdge: boolean;
	fromRightEdge: boolean;
}

/** The swipe from `a` to `b` on a screen `width` wide; none for a short or mostly vertical move (a scroll). */
export function swipeOf(a: Point, b: Point, width: number): Swipe | null {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dy) > Math.abs(dx) / 2) return null;
	return { dir: dx > 0 ? 'right' : 'left', fromLeftEdge: a.x <= EDGE, fromRightEdge: a.x >= width - EDGE };
}
