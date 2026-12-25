<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';
	import SearchHit from './SearchHit.svelte';
	import { parseAddress } from '../logic/write';

	/** Search (Ctrl+K; desktop `Dialog::Switcher`): an empty search lists the places opened last,
	 * typing lists the channels and conversations whose name matches, and under them the loaded
	 * messages with the words in their text. */
	const app = useApp();
	let open = $state(false);
	let query = $state('');
	let selected = $state(0);
	let input: HTMLInputElement | undefined = $state();

	$effect(() => {
		open = app.nav.searchOpen;
	});
	$effect(() => {
		if (!open && app.nav.searchOpen) app.nav.searchOpen = false;
	});
	$effect(() => {
		if (!open) return;
		query = '';
		selected = 0;
		void tick().then(() => input?.focus());
	});

	const hits = $derived(app.nav.search(query).slice(0, 30));
	const messages = $derived(open ? app.nav.messages(query) : []);
	/** Something that looks like an address can be written to, before the places. */
	const address = $derived(parseAddress(query));
	const first = $derived(address ? 1 : 0);
	function write() {
		open = false;
		app.writing = address;
	}
	const recent = $derived(!query.trim() && app.nav.recents().length > 0);
	$effect(() => {
		void query;
		selected = 0;
	});

	/** Keeps what the arrows chose in view. */
	function follow(el: HTMLElement, chosen: boolean) {
		const show = (on: boolean) => on && el.scrollIntoView({ block: 'nearest' });
		show(chosen);
		return { update: show };
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			selected = Math.max(0, Math.min(selected + 1, first + hits.length + messages.length - 1));
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			selected = Math.max(selected - 1, 0);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			const h = hits[selected - first];
			const m = messages[selected - first - hits.length];
			if (address && selected === 0) write();
			else if (h) app.nav.pick(h);
			else if (m) app.nav.pickMessage(m);
		}
	}
</script>

<Dialog bind:open title="Search">
	<!-- svelte-ignore a11y_autofocus -->
	<input
		bind:this={input}
		bind:value={query}
		class="input"
		autocomplete="off"
		spellcheck="false"
		placeholder="Search messages and channels"
		aria-label="Search messages and channels"
		{onkeydown}
	/>
	{#if recent}<p class="head">Recent</p>{/if}
	<ul role="listbox" aria-label="Results">
		{#if address}
			<li role="option" aria-selected={selected === 0}>
				<button class:selected={selected === 0} use:follow={selected === 0} onclick={write} onmousemove={() => (selected = 0)}>
					<span class="label">Write to {address}</span>
				</button>
			</li>
		{/if}
		{#each hits as h, i (h.target.community + '/' + h.target.channel)}
			<li role="option" aria-selected={i + first === selected}>
				<button class:selected={i + first === selected} use:follow={i + first === selected} onclick={() => app.nav.pick(h)} onmousemove={() => (selected = i + first)}>
					<span class="label">{h.target.community ? '#' : ''}{h.label}</span>
					<span class="ctx">{h.context}</span>
				</button>
			</li>
		{:else}
			{#if !address && !messages.length}<li class="none">Nothing matches.</li>{/if}
		{/each}
		{#if messages.length}<li class="head" role="presentation">Messages</li>{/if}
		{#each messages as h, i (h.conversationId + h.message.id)}
			{@const at = first + hits.length + i}
			<li role="option" aria-selected={at === selected}>
				<button class="message" class:selected={at === selected} use:follow={at === selected} onclick={() => app.nav.pickMessage(h)} onmousemove={() => (selected = at)}>
					<SearchHit hit={h} {query} />
				</button>
			</li>
		{/each}
	</ul>
	<p class="head">Searches the messages loaded on this device.</p>
</Dialog>

<style>
	.input {
		width: 100%;
		box-sizing: border-box;
	}
	.head {
		margin: 0.6rem 0 0.2rem;
		font-size: 0.75rem;
		color: var(--text-muted);
	}
	ul {
		list-style: none;
		margin: 0.4rem 0 0;
		padding: 0;
		max-height: 18rem;
		overflow-y: auto;
	}
	button {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		width: 100%;
		padding: 0.4rem 0.6rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	button.selected {
		background: var(--bg-hover);
	}
	button.message {
		display: grid;
		gap: 0.1rem;
	}
	.ctx {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.none {
		padding: 0.5rem 0.6rem;
		color: var(--text-muted);
	}
</style>
