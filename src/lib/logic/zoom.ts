// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The arithmetic of the picture viewer (desktop `view/dialog/zoom.rs`): scale 1 is one picture
// pixel to one screen point, x and y are how far the picture's middle is from the window's, and
// points are measured from the window's middle.

export interface Size {
	width: number;
	height: number;
}
export interface Point {
	x: number;
	y: number;
}
export interface View extends Point {
	scale: number;
}

export const MAX_SCALE = 8;
/** One press of + or -. */
export const ZOOM_STEP = 1.25;

/** As large as fits with `margin` around it, but never larger than the picture is. */
export function fitScale(picture: Size, box: Size, margin: number): number {
	const width = box.width - 2 * margin;
	const height = box.height - 2 * margin;
	if (width <= 0 || height <= 0) return 1;
	return Math.min(1, width / picture.width, height / picture.height);
}

export function fitView(picture: Size, box: Size, margin: number): View {
	return { scale: fitScale(picture, box, margin), x: 0, y: 0 };
}

/** Within fit and 8x, and no further than the picture's edge meeting the window's. */
export function clampView(view: View, picture: Size, box: Size, margin: number): View {
	const scale = Math.min(MAX_SCALE, Math.max(fitScale(picture, box, margin), view.scale));
	const within = (at: number, side: number, room: number) => {
		const spare = Math.max(0, (side * scale - room) / 2);
		return Math.min(spare, Math.max(-spare, at)) || 0;
	};
	return { scale, x: within(view.x, picture.width, box.width), y: within(view.y, picture.height, box.height) };
}

/** To `scale`, with the picture's point under `at` staying there (as far as the bounds let it). */
export function zoomAt(view: View, scale: number, at: Point, picture: Size, box: Size, margin: number): View {
	const to = clampView({ ...view, scale }, picture, box, margin).scale;
	const k = to / view.scale;
	return clampView({ scale: to, x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k }, picture, box, margin);
}

export function panView(view: View, dx: number, dy: number, picture: Size, box: Size, margin: number): View {
	return clampView({ scale: view.scale, x: view.x + dx, y: view.y + dy }, picture, box, margin);
}

/** A double press: from fit to real size (2x when it fits as it is), else back to fit. */
export function toggleView(view: View, at: Point, picture: Size, box: Size, margin: number): View {
	const fit = fitScale(picture, box, margin);
	if (view.scale > fit * 1.001) return { scale: fit, x: 0, y: 0 };
	return zoomAt(view, fit < 1 ? 1 : 2, at, picture, box, margin);
}

export function covers(view: View, picture: Size, at: Point): boolean {
	return Math.abs(at.x - view.x) <= (picture.width * view.scale) / 2 && Math.abs(at.y - view.y) <= (picture.height * view.scale) / 2;
}
