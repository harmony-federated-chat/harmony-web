<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The community management dialogs (desktop `view/dialog/community.rs`): community settings,
	delete community, new channel, new category, rename, delete channel or category. Their form
	state is in `ManageState`. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import { checkImage } from '../logic/profile';
	import { channelPath } from '../logic/routes';
	import Dialog from './Dialog.svelte';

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

	async function pick(e: Event, kind: 'icon' | 'banner') {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		const s = kind === 'icon' ? m.settings : m.banner;
		if (!file || !s) return;
		const bad = checkImage(file);
		if (bad) {
			s.error = bad;
			return;
		}
		const ok = await m.attempt(s, async () => {
			if (kind === 'icon') await m.setIcon(s.community, file);
			else await m.setBanner(s.community, file);
			return true;
		});
		if (ok) s.note = kind === 'icon' ? 'Icon set.' : 'Banner set.';
	}

	async function deleteCommunity(e: SubmitEvent) {
		e.preventDefault();
		const d = m.deleteCommunity;
		if (!d) return;
		const ok = await m.attempt(d, async () => {
			await m.deleteCommunityConfirmed(d.community, d.name, d.typed);
			return true;
		});
		if (ok) void goto('/channels/@me');
	}

	async function createChannel(e: SubmitEvent) {
		e.preventDefault();
		const f = m.newChannel;
		if (!f) return;
		const ch = await m.attempt(f, () => m.createChannel(f.community, f.name, f.category, f.kind, f.topic));
		// A voice channel is joined from the list, it has no page.
		if (ch && ch.kind !== 'voice') void goto(channelPath(f.community, ch.id));
	}

	async function createCategory(e: SubmitEvent) {
		e.preventDefault();
		const f = m.newCategory;
		if (f) await m.attempt(f, () => m.createCategory(f.community, f.name));
	}

	async function rename(e: SubmitEvent) {
		e.preventDefault();
		const f = m.renaming;
		if (f) await m.attempt(f, () => m.rename(f.community, f.id, f.name));
	}

	async function deleteChannel() {
		const f = m.deletingChannel;
		if (f) await m.attempt(f, () => m.deleteChannel(f.community, f.id));
	}
</script>

<Dialog bind:open={() => !!m.settings, (v) => { if (!v) m.settings = null; }} title="Community settings">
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
				<button class="btn primary" disabled={settings.busy}>{settings.busy ? 'Working...' : 'Save'}</button>
			</form>
			<div class="field">
				<label for="cs-icon">Icon</label>
				<p class="muted">PNG, JPEG or WebP, up to 2 MB.</p>
				<input id="cs-icon" type="file" accept="image/png,image/jpeg,image/webp" onchange={(e) => pick(e, 'icon')} />
			</div>
			<div class="field">
				<button class="btn" onclick={() => m.openBanner(settings.community)}>Change the banner...</button>
			</div>
		{:else}
			<p class="muted">{communityName(settings.community)}. Only people who manage the community can change its icon and banner.</p>
		{/if}
		{#if settings.error}<p class="error" role="alert">{settings.error}</p>{/if}
		{#if settings.note}<p class="note" role="status">{settings.note}</p>{/if}
		<button class="btn danger" onclick={() => ((app.leaveAsk = settings.community), (m.settings = null))}>Leave community</button>
		{#if isOwner}
			<h3 class="danger-title">Danger zone</h3>
			<button class="btn danger" onclick={() => m.openDeleteCommunity(settings.community)}>Delete community...</button>
		{/if}
	{/if}
</Dialog>

<Dialog bind:open={() => !!m.deleteCommunity, (v) => { if (!v) m.deleteCommunity = null; }} title="Delete {m.deleteCommunity?.name ?? ''}?">
	{#if m.deleteCommunity}
		{@const d = m.deleteCommunity}
		<form onsubmit={deleteCommunity}>
			<p class="muted">This can't be undone. All messages, channels and members of the community go with it.</p>
			<p class="muted">Type "{d.name}" to confirm.</p>
			<input class="input" aria-label="Community name" placeholder={d.name} bind:value={d.typed} autocomplete="off" />
			{#if d.error}<p class="error" role="alert">{d.error}</p>{/if}
			<div class="row end">
				<button class="btn" type="button" onclick={() => (m.deleteCommunity = null)}>Cancel</button>
				<button class="btn danger" disabled={d.typed !== d.name || d.busy}>{d.busy ? 'Working...' : 'Delete'}</button>
			</div>
		</form>
	{/if}
</Dialog>

<Dialog bind:open={() => !!m.newChannel, (v) => { if (!v) m.newChannel = null; }} title="New channel">
	{#if m.newChannel}
		{@const f = m.newChannel}
		{@const cats = app.structure[f.community]?.categories ?? []}
		<form onsubmit={createChannel}>
			<p class="muted">In {communityName(f.community)}</p>
			<div class="kinds" role="group" aria-label="Kind">
				{#each [['text', 'Text'], ['announcement', 'Announcement'], ['forum', 'Forum'], ...(app.voice.supported ? ([['voice', 'Voice']] as const) : [])] as const as [k, label]}
					<button type="button" class="btn" class:primary={f.kind === k} aria-pressed={f.kind === k} onclick={() => (f.kind = k)}>{label}</button>
				{/each}
			</div>
			<div class="field">
				<label for="nc-name">Name</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input id="nc-name" class="input" placeholder="channel-name" bind:value={f.name} maxlength="40" autocomplete="off" autofocus />
			</div>
			<div class="field">
				<label for="nc-topic">Topic (optional)</label>
				<input id="nc-topic" class="input" bind:value={f.topic} autocomplete="off" />
			</div>
			{#if cats.length}
				<div class="field">
					<label for="nc-cat">Category</label>
					<select id="nc-cat" class="input" bind:value={f.category}>
						<option value={null}>No category</option>
						{#each cats as c}<option value={c.id}>{c.name}</option>{/each}
					</select>
				</div>
			{/if}
			{#if f.error}<p class="error" role="alert">{f.error}</p>{/if}
			<div class="row end">
				<button class="btn" type="button" onclick={() => (m.newChannel = null)}>Cancel</button>
				<button class="btn primary" disabled={f.busy}>{f.busy ? 'Working...' : 'Create'}</button>
			</div>
		</form>
	{/if}
</Dialog>

<Dialog bind:open={() => !!m.newCategory, (v) => { if (!v) m.newCategory = null; }} title="New category">
	{#if m.newCategory}
		{@const f = m.newCategory}
		<form onsubmit={createCategory}>
			<p class="muted">In {communityName(f.community)}</p>
			<div class="field">
				<label for="nk-name">Category name</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input id="nk-name" class="input" bind:value={f.name} autocomplete="off" autofocus />
			</div>
			{#if f.error}<p class="error" role="alert">{f.error}</p>{/if}
			<div class="row end">
				<button class="btn" type="button" onclick={() => (m.newCategory = null)}>Cancel</button>
				<button class="btn primary" disabled={f.busy}>{f.busy ? 'Working...' : 'Create'}</button>
			</div>
		</form>
	{/if}
</Dialog>

<Dialog bind:open={() => !!m.renaming, (v) => { if (!v) m.renaming = null; }} title="Rename">
	{#if m.renaming}
		{@const f = m.renaming}
		<form onsubmit={rename}>
			<div class="field">
				<label for="rn-name">Name</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input id="rn-name" class="input" bind:value={f.name} autocomplete="off" autofocus />
			</div>
			{#if f.error}<p class="error" role="alert">{f.error}</p>{/if}
			<div class="row end">
				<button class="btn" type="button" onclick={() => (m.renaming = null)}>Cancel</button>
				<button class="btn primary" disabled={f.busy}>{f.busy ? 'Working...' : 'Save'}</button>
			</div>
		</form>
	{/if}
</Dialog>

<Dialog bind:open={() => !!m.banner, (v) => { if (!v) m.banner = null; }} title="Community banner">
	{#if m.banner}
		<p class="muted">A wide PNG, JPEG or WebP picture, up to 2 MB.</p>
		<input id="cs-banner" type="file" aria-label="Banner picture" accept="image/png,image/jpeg,image/webp" onchange={(e) => pick(e, 'banner')} />
		{#if m.banner.busy}<p class="note">Working...</p>{/if}
		{#if m.banner.error}<p class="error" role="alert">{m.banner.error}</p>{/if}
		{#if m.banner.note}<p class="note" role="status">{m.banner.note}</p>{/if}
	{/if}
</Dialog>

<Dialog bind:open={() => !!m.deletingChannel, (v) => { if (!v) m.deletingChannel = null; }} title={m.deletingChannel?.title ?? 'Delete'}>
	{#if m.deletingChannel}
		{@const f = m.deletingChannel}
		<p class="muted">{f.body}</p>
		{#if f.error}<p class="error" role="alert">{f.error}</p>{/if}
		<div class="row end">
			<button class="btn" onclick={() => (m.deletingChannel = null)}>Cancel</button>
			<button class="btn danger" disabled={f.busy} onclick={deleteChannel}>{f.busy ? 'Working...' : 'Delete'}</button>
		</div>
	{/if}
</Dialog>

<style>
	.muted {
		margin-top: 0;
		color: var(--text-muted);
	}
	.error {
		color: var(--danger);
	}
	.note {
		color: var(--text-muted);
	}
	.row {
		display: flex;
		gap: 0.5rem;
		margin-top: 1rem;
	}
	.row.end {
		justify-content: flex-end;
	}
	.kinds {
		display: flex;
		gap: 0.4rem;
		margin-bottom: 1rem;
	}
	.danger-title {
		margin: 1.25rem 0 0.5rem;
		color: var(--danger);
		font-size: 0.95rem;
	}
</style>
