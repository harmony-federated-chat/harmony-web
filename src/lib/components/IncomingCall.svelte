<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import { dmPath } from '../logic/routes';
	import { Ringer } from '../voice/ringer';
	import Icon from './Icon.svelte';

	const app = useApp();
	const ring = $derived(app.voice.ringing);
	const who = $derived(ring ? app.nameAt(ring.channel, ring.from) : '');
	const where = $derived.by(() => {
		const dm = ring ? app.dm(ring.channel) : undefined;
		return dm && dm.memberIds.length > 2 ? app.dmTitle(dm) : '';
	});

	// The ring sounds while a loud ring is on screen.
	const ringer = new Ringer();
	$effect(() => {
		if (ring && !ring.muted) ringer.start();
		else ringer.stop();
		return () => ringer.stop();
	});

	async function accept() {
		if (!ring) return;
		const channel = ring.channel;
		await goto(dmPath(channel));
		await app.voice.accept(channel);
	}
</script>

{#if ring}
	<div class="incoming" role="alertdialog" aria-label="Incoming call" aria-describedby="incoming-text">
		<Icon name="phone" size={22} />
		<div class="text" id="incoming-text">
			<strong>{who} is calling</strong>
			{#if where}<span>{where}</span>{/if}
			{#if ring.muted}<span class="quiet">Silent: this chat is muted</span>{/if}
		</div>
		<button class="btn primary accept" onclick={accept}>Accept</button>
		<button class="btn decline" onclick={() => app.voice.decline(ring.channel)}>Decline</button>
	</div>
{/if}

<style>
	.incoming {
		position: fixed;
		top: 16px;
		right: 16px;
		z-index: 60;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 16px;
		background: var(--bg-raised);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: var(--h-radius-xs);
		box-shadow: var(--shadow);
		max-width: calc(100vw - 32px);
	}
	.text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.text span {
		font-size: 0.85em;
		color: var(--text-muted);
	}
	.accept {
		background: var(--success);
		border-color: var(--success);
		color: var(--danger-text);
	}
	.decline {
		background: var(--danger);
		border-color: var(--danger);
		color: var(--danger-text);
	}
	@media (max-width: 700px) {
		.incoming {
			left: 16px;
			right: 16px;
			top: 8px;
		}
	}
</style>
