<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The emoji picker (desktop `view_expressions::picker_layer`), shared by the composer, reactions
	and the status: search, "Frequently used" (this device), the community's custom emoji, then the
	Unicode emoji; a Stickers tab where stickers can be sent. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { useApp } from '../state/context';
	import { UNICODE_EMOJI } from '../logic/emoji-data';
	import { parseToken, pickText, searchEmoji, searchStickers, type Pick } from '../logic/expressions';
	import ExprPicture from './ExprPicture.svelte';
	import Icon from './Icon.svelte';

	let {
		communityId,
		onpick,
		onsticker,
		onclose,
		label = 'Emoji'
	}: {
		/** The channel the emoji are for: its community's custom emoji are offered. */
		communityId: string | undefined;
		/** Picks an emoji: a Unicode emoji or a `<:name:id>` token. */
		onpick: (emoji: string) => void;
		/** Where stickers can be sent: the picker then has a Stickers tab. */
		onsticker?: (id: string) => void;
		onclose: () => void;
		label?: string;
	} = $props();

	const app = useApp();
	let tab = $state<'emoji' | 'stickers'>('emoji');
	let query = $state('');
	let card: HTMLDivElement | undefined = $state();
	let search: HTMLInputElement | undefined = $state();

	const custom = $derived((communityId && app.expressions[communityId]?.emoji) || []);
	const stickers = $derived((communityId && app.expressions[communityId]?.stickers) || []);
	const hasStickers = $derived(!!onsticker && !!communityId);
	const communityName = $derived((communityId && app.community(communityId)?.name) || 'This community');

	const picks = $derived(searchEmoji(query, custom));
	const customPicks = $derived(picks.filter((p) => 'custom' in p));
	const unicodePicks = $derived(picks.filter((p) => 'unicode' in p));
	/** With nothing typed, the user's own favourites come first (two rows). */
	const frequent = $derived.by((): Pick[] => {
		if (query.trim()) return [];
		return app.frequentEmoji(communityId, COLUMNS * 2).flatMap((e): Pick[] => {
			const t = parseToken(e);
			if (t) {
				const c = custom.find((x) => x.id === t.id);
				return c ? [{ custom: c }] : [];
			}
			const u = UNICODE_EMOJI.find(([g]) => g === e);
			return u ? [{ unicode: u[0], words: u[1] }] : [];
		});
	});
	const found = $derived(searchStickers(query, stickers));

	const COLUMNS = 9;

	// Where a finger is what one points with, a focused field brings the keyboard up over the emoji:
	// there one presses the field to search.
	onMount(() => (matchMedia('(pointer: coarse)').matches ? card : search)?.focus());

	// A click anywhere outside the picker closes it (the button that opened it marks itself).
	function outside(e: PointerEvent) {
		const t = e.target as Element | null;
		if (card && t && !card.contains(t) && !t.closest('[data-picker-toggle]')) onclose();
	}

	const tip = (p: Pick) => ('custom' in p ? `:${p.custom.name}:` : (p.words.split(' ')[0] ?? ''));
</script>

<svelte:window onpointerdown={outside} />

{#snippet grid(list: Pick[])}
	<div class="grid">
		{#each list as p ('custom' in p ? 'c' + p.custom.id : p.unicode)}
			<button type="button" class="cell" title={tip(p)} aria-label={tip(p)} onclick={() => onpick(pickText(p))}>
				{#if 'custom' in p && communityId}
					<ExprPicture community={communityId} id={p.custom.id} label=":{p.custom.name}:" size={26} />
				{:else if 'unicode' in p}
					<span class="uni" aria-hidden="true">{p.unicode}</span>
				{/if}
			</button>
		{/each}
	</div>
{/snippet}

<div class="picker" bind:this={card} role="dialog" aria-label="{label} picker" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && onclose()}>
	<div class="tabs">
		<button type="button" class:on={tab === 'emoji'} aria-pressed={tab === 'emoji'} onclick={() => (tab = 'emoji')}>Emoji</button>
		{#if hasStickers}
			<button type="button" class:on={tab === 'stickers'} aria-pressed={tab === 'stickers'} onclick={() => (tab = 'stickers')}>Stickers</button>
		{/if}
		<span class="grow"></span>
		<button type="button" class="icon-btn" aria-label="Close the picker" onclick={onclose}><Icon name="x" size={14} /></button>
	</div>
	<input
		bind:this={search}
		bind:value={query}
		type="search"
		class="input"
		placeholder={tab === 'emoji' ? 'Search emoji' : 'Search stickers'}
		aria-label={tab === 'emoji' ? 'Search emoji' : 'Search stickers'}
	/>
	<div class="body">
		{#if tab === 'emoji'}
			{#if picks.length === 0}
				<p class="muted">No emoji match that.</p>
			{:else}
				{#if frequent.length}
					<h4>Frequently used</h4>
					{@render grid(frequent)}
				{/if}
				{#if customPicks.length}
					<h4>{communityName}</h4>
					{@render grid(customPicks)}
				{/if}
				{#if unicodePicks.length}
					<h4>Emoji</h4>
					{@render grid(unicodePicks)}
				{/if}
			{/if}
		{:else if found.length === 0}
			<p class="muted">{stickers.length === 0 ? 'This community has no stickers yet.' : 'No stickers match that.'}</p>
		{:else}
			<div class="stickers">
				{#each found as s (s.id)}
					<button type="button" class="sticker" title={s.description || s.name} onclick={() => onsticker?.(s.id)}>
						{#if communityId}<ExprPicture community={communityId} id={s.id} label={s.name} size={84} />{/if}
						<small>{s.name}</small>
					</button>
				{/each}
			</div>
		{/if}
	</div>
</div>

<style>
	.picker {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		width: var(--picker-width, min(20.5rem, 92vw));
		max-height: var(--picker-height, none);
		padding: 0.6rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--bg-raised);
		box-shadow: var(--shadow);
		z-index: 20;
		outline: none;
	}
	.tabs {
		display: flex;
		align-items: center;
		gap: 0.25rem;
	}
	.tabs button:not(.icon-btn) {
		border: 0;
		border-radius: var(--h-radius-sm);
		padding: 0.25rem 0.7rem;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.tabs button.on {
		background: var(--bg-hover);
	}
	.grow {
		flex: 1;
	}
	.body {
		flex: 0 1 17.5rem;
		min-height: 0;
		overflow-y: auto;
	}
	h4 {
		margin: 0.4rem 0.2rem 0.2rem;
		font-size: 0.7rem;
		color: var(--text-faint, var(--text-muted));
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(9, minmax(0, 1fr));
		gap: 2px;
	}
	.cell {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 2rem;
		min-width: 0;
		padding: 0;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		cursor: pointer;
	}
	.cell:hover,
	.sticker:hover {
		background: var(--bg-hover);
	}
	.uni {
		font-size: 1.35rem;
		line-height: 1;
	}
	.stickers {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
	}
	.sticker {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		padding: 4px;
		border: 0;
		border-radius: var(--h-radius-md);
		background: none;
		color: var(--text-muted);
		cursor: pointer;
	}
	.muted {
		padding: 0.5rem;
		color: var(--text-muted);
	}
</style>
