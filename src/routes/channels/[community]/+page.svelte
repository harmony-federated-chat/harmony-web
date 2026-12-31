<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import MenuButton from '../../../lib/components/MenuButton.svelte';
	import Waiting from '../../../lib/components/Waiting.svelte';
	import { channelPath } from '../../../lib/logic/routes';
	import { useApp } from '../../../lib/state/context';

	const app = useApp();

	// A community URL without a channel opens its first channel.
	$effect(() => {
		const id = page.params.community ?? '';
		const s = app.structure[id];
		const first = s?.channels[0];
		if (first) void goto(channelPath(id, first.id), { replaceState: true });
	});
</script>

{#if app.arriving(page.params.community ?? '')}
	<MenuButton float />
	<Waiting />
{:else}
	<MenuButton float />
	<p class="missing">{app.unreachableNote(page.params.community ?? '') ?? 'This community has no channels yet.'}</p>
{/if}

<style>
	.missing {
		margin: auto;
		color: var(--text-muted);
	}
</style>
