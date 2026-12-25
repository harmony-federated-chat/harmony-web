<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { acceptsClick } from '../logic/long-press';

	/** The actions of a message, at the bottom of the screen (opened by a long press). Escape,
	 * a tap outside and Back close it. */
	let { onclose, children }: { onclose: () => void; children: Snippet } = $props();

	/** A press began here: until then a click is the finger that opened the sheet. */
	let armed = false;

	let dialog: HTMLDialogElement | undefined;

	/** Closes the dialog at once, before what it closes for. */
	export const close = () => dialog?.close();

	function open(el: HTMLDialogElement) {
		dialog = el;
		el.showModal();
		const down = () => (armed = true);
		// Capturing, so that nothing in the sheet sees the click that does not count.
		const click = (e: MouseEvent) => {
			if (!acceptsClick(armed, e.detail)) {
				e.preventDefault();
				e.stopPropagation();
			} else if (e.target === el) {
				onclose();
			}
		};
		el.addEventListener('pointerdown', down, true);
		el.addEventListener('click', click, true);
		return {
			destroy() {
				el.close();
			}
		};
	}
</script>

<!-- svelte-ignore a11y_autofocus -->
<dialog
	use:open
	autofocus
	aria-label="Message actions"
	oncancel={(e) => {
		e.preventDefault();
		onclose();
	}}
>
	<div class="content">{@render children()}</div>
</dialog>

<style>
	dialog {
		width: min(32rem, 100vw);
		max-width: 100vw;
		max-height: 80dvh;
		margin: auto auto 0;
		padding: 0;
		border: 1px solid var(--border);
		border-bottom: 0;
		border-radius: 14px 14px 0 0;
		background: var(--bg-raised);
		color: var(--text);
		box-shadow: var(--shadow);
		user-select: none;
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	.content {
		padding: 0.5rem 0.5rem calc(0.5rem + env(safe-area-inset-bottom));
	}
</style>
