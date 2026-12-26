// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What was pressed last, for the small dialogs that open beside it. Kept here so that not every
// button has to pass its place along. The edges are taken at the press: the entry of a menu is
// gone when its dialog opens.
import type { Edges } from './place-near';

/** An answer from the server may lie between a press and its dialog; after this the two have
 * nothing to do with each other. */
const FRESH_MS = 10_000;

let last: { edges: Edges; at: number } | null = null;

export function pressed(edges: Edges, now = Date.now()) {
	last = { edges, at: now };
}

/** The edges of what was pressed just now, or `null` (opened by a shortcut, or by itself). */
export function lastPress(now = Date.now()): Edges | null {
	return last && now - last.at <= FRESH_MS ? last.edges : null;
}

/** Takes every press in the window: a click (Enter and Space on a button are one too). */
export function watchPresses(w: Window): () => void {
	const click = (e: Event) => {
		const el = (e.target as Element | null)?.closest?.('button, a, summary, [role="button"], [role="menuitem"]');
		// A press on nothing opens nothing; one inside a dialog belongs to that dialog.
		if (!el || el.closest('dialog')) return;
		const r = el.getBoundingClientRect();
		pressed({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
	};
	const key = (e: KeyboardEvent) => {
		// A shortcut is not where the last press was.
		if (e.ctrlKey || e.metaKey || e.altKey) last = null;
	};
	w.addEventListener('click', click, true);
	w.addEventListener('keydown', key, true);
	return () => {
		w.removeEventListener('click', click, true);
		w.removeEventListener('keydown', key, true);
	};
}
