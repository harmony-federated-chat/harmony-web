<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The "Block a server" dialog, of the administration's Servers and Reports. -->
<script lang="ts">
	import type { AdminServers } from '../logic/servers.svelte';
	import Dialog from './Dialog.svelte';

	// `done` is told the domain once it is blocked.
	let { tab, done }: { tab: AdminServers; done?: (domain: string) => void } = $props();

	async function block() {
		const domain = tab.form?.domain;
		await tab.block();
		if (!tab.form && domain) done?.(domain);
	}
</script>

<Dialog bind:open={() => !!tab.form, (v) => { if (!v) tab.form = null; }} title="Block a server">
	{#if tab.form}
		{@const form = tab.form}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void block();
			}}
		>
			{#if form.fixed}
				<strong class="domain">{form.domain}</strong>
			{:else}
				<div class="field">
					<label for="block-domain">Domain</label>
					<input id="block-domain" class="input" placeholder="example.org" bind:value={form.domain} autocomplete="off" autocapitalize="none" spellcheck="false" />
				</div>
			{/if}
			<label class="switch"><input type="checkbox" bind:checked={form.subdomains} /> Also everything under it</label>
			<div class="field">
				<label for="block-note">Note (optional)</label>
				<input id="block-note" class="input" bind:value={form.note} autocomplete="off" />
			</div>
			<p>Its people are signed out here at once and can't come back.</p>
			<p class="muted small">Messages they already have stay with them, and people here can still visit that server.</p>
			{#if form.error}<p class="error" role="alert">{form.error}</p>{/if}
			<button class="btn block-it" disabled={tab.busy || (!form.fixed && !form.domain.trim())}>{tab.busy ? 'Working...' : 'Block server'}</button>
		</form>
	{/if}
</Dialog>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	form p {
		margin: 0;
	}
	.switch {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 44px;
	}
	.domain {
		overflow-wrap: anywhere;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.small {
		font-size: 0.8rem;
	}
	.error {
		color: var(--danger);
	}
	.block-it {
		background: var(--danger);
		border-color: var(--danger);
		color: var(--bg-raised);
	}
</style>
