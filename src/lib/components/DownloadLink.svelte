<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- A link to the server's download page, when it has the desktop app. Not on a phone. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { DOWNLOAD_PATH, hasDownloads } from '../logic/downloads';

	let offered = $state(false);
	onMount(() => {
		void hasDownloads((url) => fetch(url)).then((yes) => (offered = yes));
	});
</script>

{#if offered}
	<a href={DOWNLOAD_PATH} data-sveltekit-reload>Get the desktop app</a>
{/if}

<style>
	a {
		padding: 0.25rem 0.75rem;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	@media (max-width: 760px) {
		a {
			display: none;
		}
	}
</style>
