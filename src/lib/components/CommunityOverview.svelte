<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The "Name and pictures" tab of community settings (desktop `view/dialog/community.rs`), with
	leaving and, for the owner, deleting. Its form state is `ManageState.settings`. -->
<script lang="ts">
	import { useApp } from '../state/context';

	const app = useApp();
	const m = app.manage;

	const settings = $derived(m.settings);
	const mayManage = $derived(settings ? app.permsOf(settings.community).manageCommunity : false);
	const isOwner = $derived(settings ? app.permsOf(settings.community).owner : false);
	const communityName = (id: string) => app.communities.find((c) => c.id === id)?.name ?? '';

	async function saveSettings(e: SubmitEvent) {
		e.preventDefault();
		const s = m.settings;
		if (!s) return;
		if (!s.name.trim()) {
			s.error = 'Give it a name.';
			return;
		}
		const ok = await m.attempt(s, async () => {
			await m.saveCommunity(s.community, s.name, s.description);
			return true;
		});
		if (ok) s.note = 'Saved.';
	}

	function leave(community: string) {
		app.leaveAsk = community;
		m.closeModerate();
	}
</script>

{#if settings}
	{#if mayManage}
		<form onsubmit={saveSettings}>
			<div class="field">
				<label for="cs-name">Name</label>
				<input id="cs-name" class="input" placeholder="Community name" bind:value={settings.name} autocomplete="off" />
			</div>
			<div class="field">
				<label for="cs-desc">Description</label>
				<input id="cs-desc" class="input" placeholder="What is this community about?" bind:value={settings.description} autocomplete="off" />
			</div>
			<button class="btn primary save" disabled={settings.busy}>{settings.busy ? 'Working...' : 'Save'}</button>
		</form>
		<div class="field">
			<label for="cs-icon">Icon</label>
			<p class="muted">PNG, JPEG or WebP, up to 2 MB.</p>
			<input id="cs-icon" type="file" accept="image/png,image/jpeg,image/webp" onchange={(e) => m.pickImage(m.settings, 'icon', e.currentTarget)} />
		</div>
		<div class="field">
			<button class="btn" onclick={() => m.openBanner(settings.community)}>Change the banner...</button>
		</div>
	{:else}
		<p class="muted">{communityName(settings.community)}. Only people who manage the community can change its icon and banner.</p>
	{/if}
	{#if settings.error}<p class="error" role="alert">{settings.error}</p>{/if}
	{#if settings.note}<p class="note" role="status">{settings.note}</p>{/if}
	<button class="btn danger" onclick={() => leave(settings.community)}>Leave community</button>
	{#if isOwner}
		<h3 class="danger-title">Danger zone</h3>
		<button class="btn danger" onclick={() => m.openDeleteCommunity(settings.community)}>Delete community...</button>
	{/if}
{/if}

<style>
	.muted {
		margin-top: 0;
		color: var(--text-muted);
	}
	.save {
		margin-bottom: 1rem;
	}
	.error {
		color: var(--danger);
	}
	.note {
		color: var(--text-muted);
	}
	.danger-title {
		margin: 1.25rem 0 0.5rem;
		color: var(--danger);
		font-size: 0.95rem;
	}
</style>
