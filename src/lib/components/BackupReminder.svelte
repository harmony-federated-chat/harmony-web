<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// The backup needs a new way in, or there is none: above the main view until it is put off (for
	// this session, or for a week), and in the settings (`stays`) until it is done.
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';

	let {
		stays = false,
		onsetup = () => void goto('/settings#security')
	}: {
		stays?: boolean;
		/** Opens the key backup settings. */
		onsetup?: () => void;
	} = $props();
	const app = useApp();
</script>

{#if stays ? app.devices.backup?.needsNewWay : app.devices.remind}
	<div class="reminder" class:stays role="region" aria-label="Key backup reminder">
		<span>Your backup needs a new recovery code. New messages are kept only on your devices until then.</span>
		<div>
			<button class="btn primary" onclick={() => app.devices.newWay.open()}>Set it up</button>
			{#if !stays}
				<button class="btn" onclick={() => app.devices.dismissReminder()}>Later</button>
			{/if}
		</div>
	</div>
{:else if stays ? app.devices.noBackup : app.devices.remindNoBackup}
	<div class="reminder" class:stays role="region" aria-label="Key backup reminder">
		<span>No key backup. If you lose your devices, you lose your old messages.</span>
		<div>
			<button class="btn primary" onclick={onsetup}>Set up</button>
			{#if !stays}
				<button class="btn" onclick={() => app.devices.putOffNoBackup()}>Later</button>
			{/if}
		</div>
	</div>
{/if}

<style>
	.reminder {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
		background: var(--accent-soft);
	}
	.stays {
		margin-bottom: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
	}
	div > div {
		display: flex;
		gap: 0.5rem;
	}
</style>
