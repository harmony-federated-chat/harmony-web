// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Svelte actions shared by the voice stage and the preview. */

/** Shows a stream in a video element (always muted: the audio plays by its own element). */
export function show(node: HTMLVideoElement, stream: MediaStream | null) {
	node.srcObject = stream;
	void node.play().catch(() => {});
	return {
		update(next: MediaStream | null) {
			if (node.srcObject !== next) node.srcObject = next;
		},
		destroy() {
			node.srcObject = null;
		}
	};
}

/** Tells the call how wide the tile is shown and whether it is on screen: a hidden one is
 * paused at the host (harmony-voice §4.5). */
export function watch(node: HTMLElement, p: { id: string; report: (id: string, width: number, visible: boolean) => void }) {
	let seen = false;
	const send = () => p.report(p.id, node.clientWidth, seen && !document.hidden);
	const resize = new ResizeObserver(send);
	const see = new IntersectionObserver((entries) => {
		seen = entries.at(-1)?.isIntersecting ?? false;
		send();
	});
	resize.observe(node);
	see.observe(node);
	document.addEventListener('visibilitychange', send);
	return {
		destroy() {
			resize.disconnect();
			see.disconnect();
			document.removeEventListener('visibilitychange', send);
			// No longer drawn: the call stops forwarding it (§4.5).
			p.report(p.id, 0, false);
		}
	};
}
