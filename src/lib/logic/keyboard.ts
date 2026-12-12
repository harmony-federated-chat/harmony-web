// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The on-screen keyboard of a phone. A browser shows it either by shrinking the layout viewport
 * (Android Chrome with `interactive-widget=resizes-content`) or only the visual viewport (iOS
 * Safari), so both heights are watched against the tallest the page has had at this width. */

/** How much shorter than the full height counts as a keyboard (an address bar is smaller). */
export const KEYBOARD_MIN = 150;

export class Viewport {
	private full = 0;
	private width = 0;
	/** The height that is visible now: the composer must fit in it. */
	height = 0;

	/** Takes the sizes (`innerHeight`, `visualViewport.height` and the width, if known); says
	 * whether the keyboard is open. */
	update(innerHeight: number, visualHeight: number, width = this.width): boolean {
		if (width !== this.width) {
			// A turn of the phone: start over.
			this.width = width;
			this.full = 0;
		}
		this.height = Math.min(innerHeight, visualHeight);
		this.full = Math.max(this.full, innerHeight, visualHeight);
		return this.full - this.height >= KEYBOARD_MIN;
	}
}
