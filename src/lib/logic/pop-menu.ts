// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

export interface Point {
	x: number;
	y: number;
}

/** Where a menu opens: at the pointer for a right click, under the button for a press on one, and
 * under the row when the keyboard's menu key gives no place. */
export function menuPoint(e: Event): Point {
	const m = e as MouseEvent;
	if (e.type === 'contextmenu' && (m.clientX || m.clientY)) return { x: m.clientX, y: m.clientY };
	const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
	return { x: r.left, y: r.bottom + 4 };
}

/** The menu's corner so that all of it is on the screen. */
export function menuCorner(at: Point, menu: { width: number; height: number }, screen: { width: number; height: number }): Point {
	const fit = (p: number, size: number, room: number) => Math.max(8, Math.min(p, room - size - 8));
	return { x: fit(at.x, menu.width, screen.width), y: fit(at.y, menu.height, screen.height) };
}

/** Lifts a menu over the page (Svelte action): the browser's top layer, so nothing moves for it
 * and no list cuts it off. It closes when what is under it scrolls or the window changes. */
export function popMenu(node: HTMLElement, { at, close }: { at: Point; close: () => void }) {
	node.popover = 'manual';
	node.showPopover();
	const c = menuCorner(at, { width: node.offsetWidth, height: node.offsetHeight }, { width: innerWidth, height: innerHeight });
	node.style.left = `${c.x}px`;
	node.style.top = `${c.y}px`;
	const scrolled = (e: Event) => !node.contains(e.target as Node) && close();
	addEventListener('scroll', scrolled, true);
	addEventListener('resize', close);
	return {
		destroy() {
			removeEventListener('scroll', scrolled, true);
			removeEventListener('resize', close);
		}
	};
}
