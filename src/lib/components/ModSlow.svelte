<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Slow mode tab of the Moderate screen (desktop `view_moderation.rs`, `channels`). -->
<script lang="ts">
	import { useApp } from '../state/context';
	import { MAX_SLOWMODE, type SlowTab } from '../logic/modtabs.svelte';

	let { tab, community }: { tab: SlowTab; community: string } = $props();
	const app = useApp();
	const channels = $derived(app.structure[community]?.channels ?? []);
</script>

<h3>Slow mode</h3>
<p class="muted">
	Seconds members must wait between messages in a channel, up to {MAX_SLOWMODE}. Moderators are not held back. Empty or 0 turns it off.
</p>
{#if tab.notice}<p class="note" role="status">{tab.notice}</p>{/if}
<ul aria-label="Slow mode">
	{#each channels as ch (ch.id)}
		<li>
			<span class="grow"># {ch.name}</span>
			<form
				onsubmit={(e) => {
					e.preventDefault();
					void tab.set(ch.id, ch.slowmode ?? 0);
				}}
			>
				<input
					class="input"
					aria-label="Slow mode seconds for {ch.name}"
					placeholder="0"
					value={tab.value(ch.id, ch.slowmode ?? 0)}
					oninput={(e) => (tab.typed[ch.id] = e.currentTarget.value)}
				/>
				<button class="btn" aria-label="Set slow mode of {ch.name}">Set</button>
			</form>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
	}
	.grow {
		flex: 1;
	}
	form {
		display: flex;
		gap: 0.4rem;
	}
	input {
		width: 6rem;
	}
	.muted {
		color: var(--text-muted);
	}
</style>
