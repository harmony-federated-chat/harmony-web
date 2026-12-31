<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { useApp } from '../state/context';
	import type { MessageHit } from '../logic/phoneviews';
	import Icon from './Icon.svelte';
	import MenuButton from './MenuButton.svelte';
	import SearchHit from './SearchHit.svelte';

	/** A phone's search: channels and conversations by name, and the loaded messages by their
	 * text (there is no server-side message search yet). */
	const app = useApp();
	let query = $state('');
	let input: HTMLInputElement | undefined = $state();
	void tick().then(() => input?.focus());

	const places = $derived(query.trim() ? app.nav.search(query).slice(0, 10) : app.nav.recents());
	// Found anew only when the words change: a hit must not move under the finger.
	const messages = $derived.by(() => {
		const words = query;
		return untrack(() => app.nav.messages(words));
	});

	function pickPlace(h: ReturnType<typeof app.nav.search>[number]) {
		app.phoneView = null;
		app.nav.pick(h);
	}
	function pickMessage(h: MessageHit) {
		app.phoneView = null;
		app.nav.pickMessage(h);
	}
</script>

<section class="view" aria-label="Search">
	<header>
		<MenuButton />
		<input
			bind:this={input}
			bind:value={query}
			type="search"
			class="input"
			autocomplete="off"
			spellcheck="false"
			placeholder="Search messages and channels"
			aria-label="Search messages and channels"
		/>
		<button class="icon-btn" aria-label="Close search" onclick={() => (app.phoneView = null)}><Icon name="x" /></button>
	</header>
	<div class="results">
		<h3>{query.trim() ? 'Channels' : 'Recent'}</h3>
		<ul aria-label="Places">
			{#each places as h (h.target.community + '/' + h.target.channel)}
				<li>
					<button onclick={() => pickPlace(h)}>
						<span class="label">{h.target.community ? '#' : ''}{h.label}</span>
						<span class="ctx">{h.context}</span>
					</button>
				</li>
			{:else}
				<li class="none">Nothing matches.</li>
			{/each}
		</ul>
		{#if query.trim()}
			<h3>Messages</h3>
			<ul aria-label="Messages">
				{#each messages as h (h.conversationId + h.message.id)}
					<li>
						<button onclick={() => pickMessage(h)}>
							<SearchHit hit={h} {query} />
						</button>
					</li>
				{:else}
					<li class="none">No loaded message matches.</li>
				{/each}
			</ul>
		{/if}
		<p class="note">Searches the messages loaded on this device.</p>
	</div>
</section>

<style>
	.view {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		min-width: 0;
		background: var(--bg-main);
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.45rem 0.5rem;
		border-bottom: 1px solid var(--border);
	}
	.input {
		flex: 1;
		min-width: 0;
		box-sizing: border-box;
		min-height: 44px;
	}
	.results {
		overflow-y: auto;
		min-height: 0;
		padding: 0 0.5rem 1rem;
	}
	h3 {
		margin: 0.9rem 0.5rem 0.25rem;
		color: var(--text-muted);
		font-size: 0.75rem;
		text-transform: uppercase;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.results button {
		display: grid;
		gap: 0.1rem;
		width: 100%;
		min-height: 48px;
		padding: 0.5rem 0.6rem;
		border: 0;
		border-radius: var(--h-radius-md);
		background: transparent;
		color: var(--text);
		text-align: left;
	}
	.results button:hover {
		background: var(--bg-hover);
	}
	.label {
		overflow: hidden;
		text-overflow: ellipsis;
		overflow-wrap: anywhere;
	}
	.ctx {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.note {
		margin: 1rem 0.6rem 0;
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.none {
		padding: 0.6rem;
		color: var(--text-muted);
	}
</style>
