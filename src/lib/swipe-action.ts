// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { swipeOf, type Swipe } from './logic/swipe';

/** Whether a sideways move at `from` is for something there: what scrolls sideways, or a field. */
function taken(from: Element, node: HTMLElement): boolean {
	if (from.closest('input, textarea, select')) return true;
	for (let e: Element | null = from; e && e !== node; e = e.parentElement)
		if (e.scrollWidth > e.clientWidth && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
	return false;
}

/** A Svelte action: calls `onswipe` for a finger swipe that starts inside the node (touch only).
 * Where it returns true, nothing around the node sees the swipe. */
export function swipes(node: HTMLElement, onswipe: (s: Swipe) => boolean | void) {
	let handler = onswipe;
	let start: { x: number; y: number } | null = null;
	const down = (e: TouchEvent) => {
		const t = e.touches[0];
		start = e.touches.length === 1 && t && !taken(e.target as Element, node) ? { x: t.clientX, y: t.clientY } : null;
	};
	const up = (e: TouchEvent) => {
		const t = e.changedTouches[0];
		if (!start || !t) return;
		const s = swipeOf(start, { x: t.clientX, y: t.clientY }, window.innerWidth);
		start = null;
		if (s && handler(s)) e.stopPropagation();
	};
	const cancel = () => (start = null);
	node.addEventListener('touchstart', down, { passive: true });
	node.addEventListener('touchend', up, { passive: true });
	node.addEventListener('touchcancel', cancel, { passive: true });
	return {
		update(next: (s: Swipe) => boolean | void) {
			handler = next;
		},
		destroy() {
			node.removeEventListener('touchstart', down);
			node.removeEventListener('touchend', up);
			node.removeEventListener('touchcancel', cancel);
		}
	};
}
