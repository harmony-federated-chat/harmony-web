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
</script>

<button class="icon-btn menu-button" class:float aria-label="Open navigation" onclick={() => app.openNav(page.url.pathname.startsWith('/channels/@me'))}>
	<Icon name="menu" />
</button>

<style>
	.menu-button {
		display: none;
		flex: none;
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
