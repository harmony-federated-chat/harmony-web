<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { dateAndTime } from '../logic/time';
	// The new-sign-in notices above the main view (the desktop's `view_approval::banner`).
	import { methodLabel, SHOWN, spaced } from '../logic/approval';
	import { useApp } from '../state/context';

	const app = useApp();
	const ui = $derived(app.approvalUi);
	const more = $derived(Math.max(0, ui.notices.length - SHOWN));

	function when(at: number): string {
		if (at <= 0) return 'Earlier';
		const minutes = Math.round((Date.now() - at) / 60_000);
		if (minutes < 1) return 'Just now';
		if (minutes < 60) return `${minutes} min ago`;
		return dateAndTime(at);
	}
</script>

{#if ui.notices.length > 0}
	<div class="banner" role="region" aria-label="New sign-ins">
		{#each ui.notices.slice(0, SHOWN) as n (n.session)}
			{@const code = n.approved ? undefined : ui.codes[n.session]}
			{@const suspicious = n.method === 'admin_link'}
			<div class="notice" class:suspicious={suspicious && !n.approved} data-session={n.session}>
				<div class="info">
					<strong>New sign-in on {n.device}{n.approved ? '' : ' - approve?'}</strong>
					<span class="muted">{when(n.at)}, signed in {methodLabel(n.method)}.</span>
					{#if !n.approved}
						<span class="small" class:warn={suspicious}>
							It cannot read your messages until you approve it. Only approve a sign-in you made yourself.
						</span>
					{/if}
					{#if code}
						<span class="compare">
							Check that your new device shows
							<b class="code" aria-label="Comparison code" data-code={code}>{spaced(code)}</b>
						</span>
					{/if}
					{#if ui.waiting && ui.comparing === n.session}
						<span class="small" role="status">Waiting for the new device...</span>
					{/if}
				</div>
				<div class="actions">
					{#if !n.approved}
						{#if code}
							<button class="btn primary" disabled={ui.busy} onclick={() => app.approval.approve(n.session)}>
								It matches, approve
							</button>
						{:else}
							<button class="btn primary" disabled={ui.busy || !!ui.comparing} onclick={() => app.approval.compare(n.session)}>
								Approve
							</button>
						{/if}
					{/if}
					<button class="btn danger" disabled={ui.busy} onclick={() => app.approval.notMe(n.session)}>
						This wasn't me
					</button>
					<button class="btn" onclick={() => app.approval.dismiss(n.session)}>{n.approved ? 'OK' : 'Later'}</button>
				</div>
			</div>
		{/each}
		{#if more > 0}
			<span class="muted">{more} more after these</span>
		{/if}
	</div>
{/if}

<style>
	.banner {
		display: grid;
		gap: 6px;
		padding: 8px 12px;
	}
	.notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 16px;
		padding: 10px 14px;
		border-radius: var(--h-radius-md);
		background: var(--bg-raised);
	}
	.notice.suspicious {
		background: var(--mention-bg);
	}
	.info {
		display: grid;
		gap: 2px;
		flex: 1;
		min-width: 240px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.small {
		font-size: 0.8rem;
		color: var(--text-muted);
	}
	.small.warn {
		color: var(--warn);
	}
	.code {
		font-size: 1.25rem;
		margin-left: 10px;
	}
</style>
