// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { swipeOf, type Swipe } from './logic/swipe';

/** A Svelte action: calls `onswipe` for a finger swipe that starts inside the node (touch only). */
export function swipes(node: HTMLElement, onswipe: (s: Swipe) => void) {
	let handler = onswipe;
	let start: { x: number; y: number } | null = null;
	const down = (e: TouchEvent) => {
		const t = e.touches[0];
		start = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null;
	};
	const up = (e: TouchEvent) => {
		const t = e.changedTouches[0];
		if (!start || !t) return;
		const s = swipeOf(start, { x: t.clientX, y: t.clientY }, window.innerWidth);
		start = null;
		if (s) handler(s);
	};
	const cancel = () => (start = null);
	node.addEventListener('touchstart', down, { passive: true });
	node.addEventListener('touchend', up, { passive: true });
	node.addEventListener('touchcancel', cancel, { passive: true });
	return {
		update(next: (s: Swipe) => void) {
			handler = next;
		},
		destroy() {
			node.removeEventListener('touchstart', down);
			node.removeEventListener('touchend', up);
			node.removeEventListener('touchcancel', cancel);
		}
	};
}
