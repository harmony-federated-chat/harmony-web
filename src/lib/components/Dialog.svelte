<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import { placeNear, type Edges } from '../logic/place-near';

	let {
		open = $bindable(false),
		title,
		wide = false,
		locked = false,
		near = null,
		children
	}: { open: boolean; title: string; wide?: boolean; locked?: boolean; near?: Edges | null; children: Snippet } = $props();

	let el: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (!el) return;
		if (open && !el.open) el.showModal();
		if (!open && el.open) el.close();
	});

	/** Beside `near`, what was pressed; `null` is the middle of the screen. */
	let place = $state<{ left: number; top: number } | null>(null);
	$effect(() => {
		if (!el || !open || !near) {
			place = null;
			return;
		}
		const card = el;
		const put = () => (place = placeNear(near, { width: card.offsetWidth, height: card.offsetHeight }, { width: innerWidth, height: innerHeight }));
		// Again when it grows: the content often comes after it opened.
		const sizes = new ResizeObserver(put);
		sizes.observe(card);
		addEventListener('resize', put);
		put();
		return () => {
			sizes.disconnect();
			removeEventListener('resize', put);
		};
	});

	/** A press outside a card that stands beside something closes it, as a menu. */
	function pressed(e: PointerEvent) {
		if (!near || locked || !el || e.target !== el) return;
		const r = el.getBoundingClientRect();
		if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) open = false;
	}
</script>

<!-- A locked dialog (something shown only once) is not closed by Escape; the browser lets a
     second Escape through, so it is opened again. -->
<dialog
	bind:this={el}
	class:wide
	class:beside={place !== null}
	style:left={place ? `${place.left}px` : undefined}
	style:top={place ? `${place.top}px` : undefined}
	onpointerdown={pressed}
	oncancel={(e) => locked && e.preventDefault()}
	onclose={() => (locked && open ? el?.showModal() : (open = false))}
	aria-label={title}
>
	{#if open}
		<header>
			<h2>{title}</h2>
			{#if !locked}
				<button class="icon-btn" aria-label="Close" onclick={() => (open = false)}><Icon name="x" /></button>
			{/if}
		</header>
		<div class="body">{@render children()}</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(26rem, calc(100vw - 2rem));
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--bg-raised);
		color: var(--text);
		box-shadow: var(--shadow);
	}
	dialog.wide {
		width: min(60rem, calc(100vw - 2rem));
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	dialog.beside {
		right: auto;
		bottom: auto;
		margin: 0;
	}
	dialog.beside::backdrop {
		background: none;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 1.25rem 0;
	}
	h2 {
		margin: 0;
		font-size: 1.15rem;
	}
	.body {
		padding: 1rem 1.25rem 1.25rem;
	}
</style>
