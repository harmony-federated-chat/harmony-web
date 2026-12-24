<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { useApp } from '../state/context';
	import { searchMessages, snippet, type MessageHit } from '../logic/phoneviews';
	import DeviceNote from './DeviceNote.svelte';

	/** The phone's Search tab: channels and conversations by name, and the loaded messages by their
	 * text (there is no server-side message search yet). */
	const app = useApp();
	let query = $state('');
	let input: HTMLInputElement | undefined = $state();
	void tick().then(() => input?.focus());

	const places = $derived(query.trim() ? app.nav.search(query).slice(0, 10) : app.nav.recents());
	const messages = $derived.by(() => {
		if (!query.trim()) return [];
		const listed = Object.entries(app.conversations).filter(([id]) => !app.dmHidden(id));
		const convs = listed.map(([id, c]) => {
			const thread = app.threads.list.find(id);
			const label = thread
				? thread.name
				: (app.dm(id) ? app.dmTitle(app.dm(id)!) : (channelName(id) ?? id));
			return { id, label, messages: c.messages.filter((m) => !app.isHidden(m)) };
		});
		return searchMessages(convs, query);
	});
	function channelName(id: string): string | undefined {
		for (const s of Object.values(app.structure)) {
			const c = s.channels.find((x) => x.id === id);
			if (c) return `#${c.name}`;
		}
		return undefined;
	}

	function pickPlace(h: ReturnType<typeof app.nav.search>[number]) {
		app.phoneView = null;
		app.nav.pick(h);
	}
	function pickMessage(h: MessageHit) {
		app.phoneView = null;
		const thread = app.threads.list.find(h.conversationId);
		if (thread) return app.openThread(thread);
		const community = app.communityOf(h.conversationId);
		app.lanes.openPlace({ community: community ?? null, channel: h.conversationId }, 'auto');
	}
</script>

<section class="view" aria-label="Search">
	<header>
		<input
			bind:this={input}
			bind:value={query}
			type="search"
			class="input"
			placeholder="Search messages and channels"
			aria-label="Search messages and channels"
		/>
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
							<span class="ctx">{h.label} · {app.writerName(h.message)}</span>
							<span class="label">{snippet(h.message.content, query)}</span>
							<DeviceNote message={h.message} />
						</button>
					</li>
				{:else}
					<li class="none">No loaded message matches.</li>
				{/each}
			</ul>
		{/if}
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
		padding: 0.75rem 1rem;
		border-bottom: 1px solid var(--border);
	}
	.input {
		width: 100%;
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
	button {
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
	button:hover {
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
	.none {
		padding: 0.6rem;
		color: var(--text-muted);
	}
</style>
