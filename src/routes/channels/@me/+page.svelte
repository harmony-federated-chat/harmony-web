<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import DmList from '../../../lib/components/DmList.svelte';
	import Icon from '../../../lib/components/Icon.svelte';
	import UserPanel from '../../../lib/components/UserPanel.svelte';
	import { useApp } from '../../../lib/state/context';

	const app = useApp();
	const empty = $derived(app.empty);
	/** "Create a community" only where the home server lets this account. */
	let mayCreate = $state(false);
	$effect(() => {
		if (empty && app.me) void app.backend.creationCheck(null).then((c) => (mayCreate = c.allowed), () => {});
	});
</script>

<svelte:head><title>Direct messages · Harmony</title></svelte:head>

<!-- A phone has no list beside this page: the list is the page. -->
{#if !empty}<div class="list"><DmList /><UserPanel /></div>{/if}
<section class:listed={!empty}>
	<button class="icon-btn menu" aria-label="Open navigation" onclick={() => (app.navOpen = true)}>
		<Icon name="menu" />
	</button>
	<div class="hero">
		<Icon name="chat" size={48} />
		<h1>Direct messages</h1>
		{#if empty}
			<p>You have no conversations or communities yet.</p>
			<div class="ways">
				<button class="btn primary" onclick={() => (app.railAsk = 'join')}>Join with an invite</button>
				{#if mayCreate}<button class="btn" onclick={() => (app.railAsk = 'create')}>Create a community</button>{/if}
				<button class="btn" onclick={() => (app.writing = '')}>Write to somebody</button>
			</div>
		{:else}
			<p>Pick a conversation from the list, or open a community and select a member to start a new one.</p>
		{/if}
	</div>
</section>

<style>
	.list {
		display: none;
	}
	section {
		flex: 1;
		display: grid;
		place-items: center;
		padding: 1rem;
		position: relative;
	}
	.menu {
		display: none;
		position: absolute;
		top: 0.7rem;
		left: 0.5rem;
	}
	.hero {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		max-width: 26rem;
		text-align: center;
		color: var(--text-muted);
	}
	h1 {
		margin: 0;
		color: var(--text);
		font-size: 1.4rem;
	}
	p {
		margin: 0;
	}
	.ways {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}
	@media (max-width: 760px) {
		.menu {
			display: inline-grid;
		}
		.list {
			display: flex;
			flex: 1;
			flex-direction: column;
			min-width: 0;
			min-height: 0;
			background: var(--bg-sidebar);
		}
		.listed {
			display: none;
		}
	}
</style>
