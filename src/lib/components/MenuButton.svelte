<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';

	/** A phone's way to the navigation drawer, at the top left of every screen (hidden on wider
	 * windows). `float`: the screen has no header to hold it. */
	let { float = false }: { float?: boolean } = $props();
	const app = useApp();
	// The open drawer shows for itself what waits, on the rail.
	const waits = $derived(!app.navOpen && app.waitsElsewhere(page.params.channel ?? page.params.dm));
</script>

<button class="icon-btn menu-button" class:float aria-label={waits ? 'Open navigation, new messages' : 'Open navigation'} onclick={() => app.openNav(page.url.pathname.startsWith('/channels/@me'))}>
	<Icon name="menu" />
	{#if waits}<i class="waiting" aria-hidden="true"></i>{/if}
</button>

<style>
	.menu-button {
		display: none;
		flex: none;
		position: relative;
	}
	.waiting {
		position: absolute;
		top: 6px;
		right: 6px;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--cta);
	}
	.float {
		position: absolute;
		top: 0.45rem;
		left: 0.5rem;
		z-index: 1;
	}
	@media (max-width: 760px) {
		.menu-button {
			display: inline-grid;
		}
	}
</style>
