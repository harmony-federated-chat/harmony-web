<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import { placeNear, type Edges } from '../logic/place-near';
	import { lastPress } from '../logic/last-press';

	let {
		open = $bindable(false),
		title,
		wide = false,
		locked = false,
		near = null,
		pop = false,
		children
	}: { open: boolean; title: string; wide?: boolean; locked?: boolean; near?: Edges | null; pop?: boolean; children: Snippet } = $props();

	let el: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (!el) return;
		if (open && !el.open) el.showModal();
		if (!open && el.open) el.close();
	});

	/** What it stands beside: `near`, or with `pop` whatever was pressed to open it. */
	let beside = $state.raw<Edges | null>(null);
	/** Something was typed or chosen: a press outside must not throw it away. */
	let touched = false;
	$effect(() => {
		touched = false;
		beside = open ? (near ?? (pop ? untrack(() => lastPress()) : null)) : null;
	});

	/** Its corner then; `null` is the middle of the screen. */
	let place = $state<{ left: number; top: number } | null>(null);
	$effect(() => {
		if (!el || !open || !beside) {
			place = null;
			return;
		}
		const card = el;
		const edges = beside;
		const put = () => (place = placeNear(edges, { width: card.offsetWidth, height: card.offsetHeight }, { width: innerWidth, height: innerHeight }));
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
		if (!place || touched || locked || !el || e.target !== el) return;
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
	oninput={() => (touched = true)}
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
