<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { Readers } from '../logic/readers.svelte';
	import { useApp } from '../state/context';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';

	/** The lock in the header of a private channel, and the list it opens. */
	let { channel, community }: { channel: string; community: string } = $props();

	const app = useApp();
	const readers = new Readers((c) => app.backend.channelReaders(c));
	let root = $state<HTMLElement>();
	let button = $state<HTMLButtonElement>();
	let list = $state<HTMLElement>();

	$effect(() => {
		void app.readersRev;
		untrack(() => readers.refresh());
	});
	$effect(() => list?.focus());

	function close() {
		readers.close();
		// Not away from where a click put it.
		const at = document.activeElement;
		if (!at || at === document.body || root?.contains(at)) button?.focus();
	}
	const outside = (e: MouseEvent) => {
		if (readers.open && !e.composedPath().includes(root!)) close();
	};
	const onkeydown = (e: KeyboardEvent) => {
		if (e.key !== 'Escape' || !readers.open) return;
		e.stopPropagation();
		e.preventDefault();
		close();
	};
</script>

<svelte:window onclickcapture={outside} />

<!-- svelte-ignore a11y_no_static_element_interactions (Escape, from the button or the list) -->
<div class="readers" bind:this={root} {onkeydown}>
	<button bind:this={button} class="icon-btn" aria-label="Who can read this channel" title="Who can read this channel" aria-haspopup="dialog" aria-expanded={readers.open} onclick={() => (readers.open ? close() : readers.show(channel))}>
		<Icon name="lock" size={16} />
	</button>
	{#if readers.open}
		<div class="list" bind:this={list} role="dialog" aria-label="Who can read this channel" tabindex="-1">
			<h2>Who can read this channel</h2>
			{#if readers.people === null}
				<p>Not known yet.</p>
			{:else if readers.people}
				<ul>
					{#each readers.people as id (id)}
						{@const who = app.shownIn(community, id)}
						<li><Avatar {id} name={who.name} size={24} picture={who.picture} /> <span>{who.name}</span></li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>

<style>
	.readers {
		position: relative;
		flex: none;
	}
	.list {
		position: absolute;
		z-index: 30;
		top: 100%;
		left: 0;
		width: max-content;
		min-width: 14rem;
		max-width: min(20rem, 80vw);
		max-height: 18rem;
		overflow-y: auto;
		padding: 0.5rem 0.7rem;
		background: var(--bg-raised);
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		box-shadow: var(--shadow);
	}
	h2 {
		margin: 0 0 0.3rem;
		font-size: 0.8rem;
		color: var(--text-muted);
	}
	p {
		margin: 0;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.2rem 0;
	}
	li span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
