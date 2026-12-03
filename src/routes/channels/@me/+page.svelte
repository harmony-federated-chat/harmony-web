<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import Icon from '../../../lib/components/Icon.svelte';
	import { useApp } from '../../../lib/state/context';

	const app = useApp();
</script>

<svelte:head><title>Direct messages · Harmony</title></svelte:head>

<section>
	<button class="icon-btn menu" aria-label="Open navigation" onclick={() => (app.navOpen = true)}>
		<Icon name="menu" />
	</button>
	<div class="hero">
		<Icon name="chat" size={48} />
		<h1>Direct messages</h1>
		<p>Pick a conversation from the list, or open a community and select a member to start a new one.</p>
	</div>
</section>

<style>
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
	@media (max-width: 760px) {
		.menu {
			display: inline-grid;
		}
	}
</style>
