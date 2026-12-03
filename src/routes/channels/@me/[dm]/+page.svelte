<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { page } from '$app/state';
	import ChatView from '../../../../lib/components/ChatView.svelte';
	import { useApp } from '../../../../lib/state/context';

	const app = useApp();
	const dm = $derived(app.dm(page.params.dm ?? ''));
</script>

{#if dm}
	{#key dm.id}
		<ChatView conversationId={dm.id} title={app.dmTitle(dm)} peerId={app.dmPeer(dm)?.id} />
	{/key}
{:else}
	<p class="missing">This conversation does not exist.</p>
{/if}

<style>
	.missing {
		margin: auto;
		color: var(--text-muted);
	}
</style>
