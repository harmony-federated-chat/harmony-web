<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import BlockedLine from './BlockedLine.svelte';
	import DeviceNote from './DeviceNote.svelte';
	import Icon from './Icon.svelte';
	import Markdown from './Markdown.svelte';
	import { dateAndTime } from '../logic/time';

	/** The pinned messages beside the conversation (desktop `pins_panel`). */
	let { conversationId, onjump }: { conversationId: string; onjump: (id: string) => void } = $props();
	const app = useApp();
	const pins = $derived(app.pinsOf(conversationId));
	// Opening the panel lists the pins again: there is no event for a pin of someone else.
	$effect(() => {
		void app.loadPins(conversationId);
	});
	/** Pins of a blocked person asked for with "Show". */
	let revealed = $state<string[]>([]);
	$effect.pre(() => {
		void conversationId;
		revealed = [];
	});
</script>

<aside class="pins" aria-label="Pinned messages">
	<header>
		<h2>Pinned messages</h2>
		<small>{pins.length} of 50</small>
		<button class="icon-btn" aria-label="Close pinned messages" onclick={() => app.lanes.close('pins')}><Icon name="x" size={16} /></button>
	</header>
	<ul>
		{#if pins.length === 0}
			<li class="empty">Nothing is pinned yet. Pin a message with its buttons: point at it, or hold it on a touch screen.</li>
		{/if}
		{#each pins as p (p.message.id)}
			<li>
				{#if app.isHidden(p.message) && !revealed.includes(p.message.id)}
					<BlockedLine shows="pin-{p.message.id}" onshow={() => (revealed = [...revealed, p.message.id])} />
				{:else}
					<button class="head" id="pin-{p.message.id}" onclick={() => onjump(p.message.id)}>
						<strong>{app.writerName(p.message)}</strong>
						<time>{dateAndTime(p.message.createdAt)}</time>
						<span class="jump">Jump</span>
					</button>
					{#if p.message.content}<div class="pinned-text"><Markdown blocks={app.markdown(p.message.content)} ctx={app.mdContext(p.message.conversationId, p.message)} /></div>{:else if p.message.sticker}<p>[sticker]</p>{:else}<p>Attachment</p>{/if}
					<DeviceNote message={p.message} />
					<div class="foot">
						<small>Pinned by {app.nameAt(conversationId, p.pinnedBy)}</small>
						<button class="linklike" onclick={() => app.setPinned(conversationId, p.message.id, false)}>Unpin</button>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
</aside>

<style>
	.linklike {
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		font-size: 0.85rem;
		cursor: pointer;
		padding: 0;
	}
	.pins {
		width: 18rem;
		flex: none;
		display: flex;
		flex-direction: column;
		border-left: 1px solid var(--border);
		min-height: 0;
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		height: 52px;
		padding: 0 0.75rem;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		flex: 1;
		margin: 0;
		font-size: 1rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0.5rem;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	li {
		padding: 0.4rem 0.5rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
	}
	.empty {
		background: none;
		color: var(--text-muted);
	}
	.head {
		display: flex;
		gap: 0.5rem;
		width: 100%;
		border: 0;
		background: none;
		color: inherit;
		padding: 0;
		cursor: pointer;
		text-align: left;
	}
	.jump {
		margin-left: auto;
		color: var(--text-muted);
	}
	time {
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	p {
		margin: 0.25rem 0;
		overflow-wrap: anywhere;
	}
	.foot {
		display: flex;
		justify-content: space-between;
	}
	@media (max-width: 800px) {
		.pins {
			position: absolute;
			inset: 0 0 0 auto;
			background: var(--bg);
			z-index: 5;
		}
	}
</style>
