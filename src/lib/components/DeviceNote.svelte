<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { Message } from '../backend/types';
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';

	/** What is said about the device of a message (harmony-chat §4.8.3), wherever its text is shown. */
	let { message }: { message: Message } = $props();
	const app = useApp();
	const device = $derived(app.deviceMark(message));
</script>

{#if device === 'unapproved'}
	<span class="device warn"><Icon name="alert" size={14} /> Sent from a device that isn't approved</span>
{:else if device === 'unchecked'}
	<span class="device mild">Couldn't check this device yet</span>
{/if}

<style>
	.device {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0.25rem 0 0;
		font-size: 0.82rem;
		white-space: normal;
	}
	.warn {
		color: var(--warn);
	}
	.mild {
		color: var(--text-muted);
	}
</style>
