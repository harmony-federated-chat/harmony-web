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

/** The corner of a panel that belongs to a button: above it if there is room, else below, and all
 * of it on the screen. Its right edge is the button's while that fits. */
export function panelCorner(anchor: { top: number; right: number; bottom: number }, panel: { width: number; height: number }, screen: { width: number; height: number }): Point {
	const above = anchor.top - panel.height - 4;
	return menuCorner({ x: anchor.right - panel.width, y: above >= 8 ? above : anchor.bottom + 4 }, panel, screen);
}

/** Lifts a panel over the page (Svelte action), at the element it stands in: a narrow lane or a
 * list does not cut it off. It follows that element when the page scrolls or changes its size.
 * With `off` it stays where its CSS puts it. */
export function popPanel(node: HTMLElement, { off = false }: { off?: boolean } = {}) {
	const anchor = node.parentElement;
	if (off || !anchor) return;
	node.popover = 'manual';
	Object.assign(node.style, { position: 'fixed', inset: 'auto', margin: '0', padding: '0', border: '0', background: 'none', overflow: 'visible' });
	node.showPopover();
	const place = () => {
		const c = panelCorner(anchor.getBoundingClientRect(), { width: node.offsetWidth, height: node.offsetHeight }, { width: innerWidth, height: innerHeight });
		node.style.left = `${c.x}px`;
		node.style.top = `${c.y}px`;
	};
	place();
	const scrolled = (e: Event) => !node.contains(e.target as Node) && place();
	addEventListener('scroll', scrolled, true);
	addEventListener('resize', place);
	return {
		destroy() {
			removeEventListener('scroll', scrolled, true);
			removeEventListener('resize', place);
		}
	};
}
