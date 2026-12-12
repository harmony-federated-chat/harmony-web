<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { useApp } from '../state/context';
	import { groupTimeline } from '../logic/grouping';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import MessageItem from './MessageItem.svelte';

	let { conversationId, title }: { conversationId: string; title: string } = $props();
	const app = useApp();

	const conv = $derived(app.conversation(conversationId));
	const items = $derived(groupTimeline(conv.messages));
	const byId = $derived(new Map(conv.messages.map((m) => [m.id, m])));

	let scroller: HTMLDivElement | undefined = $state();
	let atBottom = $state(true);
	let prevHeight = 0;
	let firstId: string | undefined;
	let lastId: string | undefined;
	let newBelow = $state(false);

	const dayLabel = (ts: number) => {
		const d = new Date(ts);
		const today = new Date();
		const yesterday = new Date(Date.now() - 86_400_000);
		if (d.toDateString() === today.toDateString()) return 'Today';
		if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
		return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
	};

	function onscroll() {
		if (!scroller) return;
		atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
		if (atBottom) newBelow = false;
		if (scroller.scrollTop < 160 && conv.hasMore && !conv.loading) void app.loadOlder(conversationId);
	}

	function toBottom() {
		if (!scroller) return;
		scroller.scrollTop = scroller.scrollHeight;
		newBelow = false;
	}

	// Keep the scroll position sensible when messages change.
	$effect(() => {
		const msgs = conv.messages;
		const el = scroller;
		if (!el) return;
		const first = msgs[0]?.id;
		const last = msgs.at(-1)?.id;
		const lastMine = msgs.at(-1)?.authorId === app.me?.id;
		void tick().then(() => {
			if (firstId === undefined && last) {
				toBottom(); // first render of this conversation
			} else if (first !== firstId && last === lastId) {
				el.scrollTop += el.scrollHeight - prevHeight; // older page prepended
			} else if (last !== lastId) {
				if (atBottom || lastMine) toBottom();
				else newBelow = true;
			}
			firstId = first;
			lastId = last;
			prevHeight = el.scrollHeight;
			// A short first page may not fill the viewport; fetch more.
			if (el.scrollHeight <= el.clientHeight && conv.hasMore && !conv.loading) void app.loadOlder(conversationId);
		});
	});

	/** Scrolls to a message and flashes it; one that is not loaded is loaded with the page around it. */
	export async function jump(id: string) {
		if (!(await app.jumpTo(conversationId, id))) return;
		await tick();
		const el = document.getElementById('msg-' + id);
		if (!el) return;
		el.scrollIntoView({ block: 'center', behavior: 'smooth' });
		el.classList.remove('flash');
		void el.offsetWidth;
		el.classList.add('flash');
	}

	async function toLatest() {
		await app.loadLatest(conversationId);
		await tick();
		toBottom();
	}
</script>

<div class="timeline">
	<div class="scroller" bind:this={scroller} {onscroll} role="log" aria-label="Messages in {title}" aria-live="polite">
		{#if conv.hasMore}
			<div class="older">
				<button class="btn" disabled={conv.loading} onclick={() => app.loadOlder(conversationId)}>
					{conv.loading ? 'Loading…' : 'Load older messages'}
				</button>
			</div>
		{:else if conv.loaded}
			<div class="start">
				<h2>This is the beginning of {title}</h2>
				<p>Say something to get things going.</p>
			</div>
		{/if}

		{#each items as item (item.key)}
			{#if item.kind === 'day'}
				<div class="day" role="separator"><span>{dayLabel(item.timestamp)}</span></div>
			{:else}
				<div class="group">
					{#each item.messages as m, i (m.id)}
						<MessageItem
							message={m}
							compact={i > 0}
							replied={m.replyTo ? byId.get(m.replyTo) : undefined}
							onjump={jump}
						/>
					{/each}
				</div>
			{/if}
		{/each}

		{#if conv.hasNewer}
			<div class="older">
				<button class="btn" onclick={toLatest}>Jump to the latest messages</button>
			</div>
		{/if}

		{#if !conv.loaded && conv.loading}
			<p class="loading">Loading messages…</p>
		{/if}
	</div>

	{#if newBelow}
		<button class="jump btn primary" onclick={toBottom}><Icon name="down" size={14} /> New messages</button>
	{/if}
</div>

<style>
	.timeline {
		position: relative;
		flex: 1;
		min-height: 0;
	}
	.scroller {
		height: 100%;
		overflow-y: auto;
		padding: 1rem 0 0.5rem;
		overflow-anchor: none;
	}
	.group {
		margin-top: 0.9rem;
	}
	.day {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 1.2rem 1rem 0.2rem;
		color: var(--text-faint);
		font-size: 0.75rem;
		font-weight: 600;
	}
	.day::before,
	.day::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--border);
	}
	.older,
	.start {
		padding: 0.5rem 1rem 1rem;
		text-align: center;
	}
	.start h2 {
		margin: 1rem 0 0.25rem;
		font-size: 1.3rem;
	}
	.start p,
	.loading {
		margin: 0;
		color: var(--text-muted);
		text-align: center;
	}
	.jump {
		position: absolute;
		left: 50%;
		bottom: 0.75rem;
		transform: translateX(-50%);
		box-shadow: var(--shadow);
	}
</style>
