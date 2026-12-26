<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The dialogs of the user's own preferences: notification settings of a community or channel
	(desktop `view_notif.rs`), message requests, who can message me and personal invite links
	(`view/dialog/dm.rs`), the folder name (`view/dialog/community.rs`) and the readers of a message
	(`view_receipts.rs`). Their state is in `PrefsState`. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import { dmPath } from '../logic/routes';
	import { MUTES, muteNote, type Choice } from '../logic/notif.svelte';
	import { formatAgo } from '../logic/text';
	import Avatar from './Avatar.svelte';
	import Dialog from './Dialog.svelte';

	const app = useApp();
	const p = app.prefs;

	const target = $derived(p.notifDialog);
	const setting = $derived(target ? (target.scope === 'community' ? p.notif.community(target.id) : p.notif.channel(target.id)) : null);
	const title = $derived.by(() => {
		if (!target) return '';
		if (target.scope === 'community') return app.community(target.id)?.name ?? 'Community';
		const dm = app.dm(target.id);
		if (dm) return app.dmTitle(dm);
		for (const s of Object.values(app.structure)) {
			const c = s.channels.find((x) => x.id === target.id);
			if (c) return `#${c.name}`;
		}
		return 'Conversation';
	});
	const levels = $derived.by((): [string, Choice][] => [
		['All messages', { level: 'all' }],
		['Mentions only', { level: 'mentions' }],
		['Nothing', { level: 'none' }],
		[target?.scope === 'channel' ? 'Default (as the community)' : 'Default (mentions only)', { level: null }]
	]);

	async function accept(id: string) {
		try {
			const dm = await app.acceptDmRequest(id);
			if (app.dmRequests.length === 0) p.requestsOpen = false;
			app.lanes.openPlace({ community: null, channel: dm.id }, 'auto');
		} catch (e) {
			p.requestError = e instanceof Error ? e.message : String(e);
		}
	}

	const allowed = (community: string) => p.privacy?.value?.communities[community] ?? p.privacy?.value?.dmFrom === 'community';
	const readers = $derived(p.readers ? (p.receipts.under(p.readers.conversationId, app.conversation(p.readers.conversationId).messages, app.me?.id ?? '').get(p.readers.messageId) ?? []) : []);
	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			app.error = 'Could not copy. Select the link and copy it yourself.';
		}
	}

	const privacyOpen = $derived(!!p.privacy);
	$effect(() => {
		if (privacyOpen) void app.loadBlocks();
	});
</script>

<Dialog pop bind:open={() => !!p.notifDialog, (v) => { if (!v) p.notifDialog = null; }} title="Notifications">
	{#if target && setting}
		<p class="muted">{title}</p>
		<div class="group" role="group" aria-label="Notify me for">
			<strong>Notify me for</strong>
			{#each levels as [label, choice] (label)}
				{@const on = typeof choice === 'object' && 'level' in choice && setting.level === choice.level}
				<button class="choice" class:on aria-pressed={on} onclick={() => p.chooseNotification(target.scope, target.id, choice)}>
					<span class="tick">{on ? '✓' : ''}</span>{label}
				</button>
			{/each}
		</div>
		<div class="group" role="group" aria-label="Mute">
			<strong>Mute</strong>
			{#if setting.mutedUntil && setting.mutedUntil > p.now}
				<p class="muted">{muteNote(setting.mutedUntil, p.now)}</p>
				<button class="choice" onclick={() => p.chooseNotification(target.scope, target.id, 'unmute')}><span class="tick"></span>Unmute</button>
			{/if}
			{#each MUTES as [mute, label] (label)}
				<button class="choice" onclick={() => p.chooseNotification(target.scope, target.id, { mute })}><span class="tick"></span>{label}</button>
			{/each}
		</div>
		<div class="actions"><button class="btn" onclick={() => (p.notifDialog = null)}>Close</button></div>
	{/if}
</Dialog>

<Dialog pop bind:open={() => p.requestsOpen, (v) => (p.requestsOpen = v)} title="Message requests">
	<p class="muted">People who are not in your messages yet. They are not told whether you read this, and nothing from them is loaded until you accept.</p>
	<div class="list">
		{#each [...app.dmRequests].reverse() as r (r.id)}
			<div class="card">
				<!-- No picture: it would be asked of their account, which a persona hides. -->
				<Avatar id={r.from} name={r.name} size={32} />
				<div class="what">
					<strong>{r.name}</strong>
					<small>{r.from}</small>
					{#if r.server}
						<small>The conversation is on {r.server}. Your app connects there when you accept.</small>
					{/if}
					{#if r.text}
						<p>{r.text}</p>
						<small class="faint">Unverified until you accept</small>
					{:else}
						<p class="muted">wants to message you</p>
					{/if}
					<div class="row">
						<button class="btn primary" onclick={() => accept(r.id)}>Accept</button>
						<button class="btn" onclick={() => p.ignoreRequest(r.id, !r.ignored)}>{r.ignored ? 'Stop ignoring' : 'Ignore'}</button>
						<button class="btn danger" onclick={() => p.blockRequest(r.id, false)}>Block</button>
						<button class="btn danger" onclick={() => p.blockRequest(r.id, true)}>Block and report</button>
					</div>
				</div>
			</div>
		{:else}
			<p class="muted">No requests.</p>
		{/each}
	</div>
	{#if p.requestError}<p class="error" role="alert">{p.requestError}</p>{/if}
	<div class="actions"><button class="btn primary" onclick={() => (p.requestsOpen = false)}>Done</button></div>
</Dialog>

<Dialog pop bind:open={() => !!p.privacy, (v) => { if (!v) p.privacy = null; }} title="Who can message me">
	{#if p.privacy}
		<p class="muted">Everyone else sends a request first. You decide whether to accept it.</p>
		{#if !p.privacy.value}
			<p class="muted">Loading...</p>
		{:else}
			{@const v = p.privacy.value}
			<div class="group" role="radiogroup" aria-label="Who can message me">
				{#each [['nobody', 'Only people I accepted'], ['community', 'People who share a community with me'], ['anyone', 'Anyone']] as [value, label] (value)}
					<button class="choice" class:on={v.dmFrom === value} role="radio" aria-checked={v.dmFrom === value} onclick={() => p.setDmFrom(value)}>
						<span class="tick">{v.dmFrom === value ? '●' : '○'}</span>{label}
					</button>
				{/each}
			</div>
			<div class="group">
				<strong>Communities</strong>
				{#each app.communities as c (c.id)}
					<label class="check">
						<input type="checkbox" checked={allowed(c.id)} onchange={() => p.setCommunityDms(c.id, !allowed(c.id))} />
						Members of {c.name} may message me
					</label>
				{/each}
			</div>
		{/if}
		<div class="group">
			<strong>Blocked people</strong>
			{#each app.blocked as id (id)}
				<div class="blocked">
					<!-- By address alone: a block made from a persona would tell whose it is. -->
					<span>{id}</span>
					<button class="btn" aria-label="Unblock {id}" onclick={() => app.unblock(id)}>Unblock</button>
				</div>
			{:else}
				<p class="muted">You have not blocked anybody.</p>
			{/each}
		</div>
		{#if p.privacy.error}<p class="error" role="alert">{p.privacy.error}</p>{/if}
		<div class="actions"><button class="btn primary" onclick={() => (p.privacy = null)}>Done</button></div>
	{/if}
</Dialog>

<Dialog pop bind:open={() => !!p.invites, (v) => { if (!v) p.invites = null; }} title="Invite to DM">
	{#if p.invites}
		<p class="muted">Share a personal link. Whoever opens it can start a chat with you.</p>
		{#if !p.invites.list}
			<p class="muted">Loading...</p>
		{:else if p.invites.list.length === 0}
			<p class="muted">You have no links yet.</p>
		{/if}
		{#each p.invites.list ?? [] as inv (inv.code)}
			<div class="card col">
				<code class="link">{inv.link}</code>
				<small class="muted">{inv.maxUses !== null ? `${inv.uses} of ${inv.maxUses} used` : `${inv.uses} used`}</small>
				<div class="row">
					<button class="btn" onclick={() => copy(inv.link)}>Copy</button>
					<button class="btn danger" onclick={() => p.revokeInvite(inv.code)}>Revoke</button>
				</div>
			</div>
		{/each}
		{#if p.invites.error}<p class="error" role="alert">{p.invites.error}</p>{/if}
		<div class="actions">
			<button class="btn" onclick={() => p.newInvite()}>New link</button>
			<button class="btn primary" onclick={() => (p.invites = null)}>Done</button>
		</div>
	{/if}
</Dialog>

<Dialog pop bind:open={() => !!p.folderName, (v) => { if (!v) p.folderName = null; }} title="Folder name">
	{#if p.folderName}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void p.saveFolderName();
			}}
		>
			<p class="muted">Leave it empty for no name.</p>
			<div class="field">
				<label for="folder-name">Name</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input id="folder-name" class="input" bind:value={p.folderName.name} maxlength="32" autofocus autocomplete="off" />
			</div>
			<div class="actions">
				<button type="button" class="btn" onclick={() => (p.folderName = null)}>Cancel</button>
				<button class="btn primary">Save</button>
			</div>
		</form>
	{/if}
</Dialog>

<Dialog pop bind:open={() => !!p.readers, (v) => { if (!v) p.readers = null; }} title="Read up to here">
	{#if p.readers}
		<p class="muted">The last message each of them has read.</p>
		{#each readers as r (r.user)}
			{@const who = app.shownAt(p.readers.conversationId, r.user)}
			<div class="card">
				<Avatar id={who.seed} name={who.name} size={28} picture={who.picture} />
				<strong class="grow">{who.name}</strong>
				<small class="muted">{r.at ? `read ${formatAgo(p.now, r.at)}` : 'read'}</small>
			</div>
		{:else}
			<p class="muted">Nobody stopped here any more.</p>
		{/each}
		<div class="actions"><button class="btn" onclick={() => (p.readers = null)}>Close</button></div>
	{/if}
</Dialog>

<style>
	.blocked {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.blocked > span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.muted {
		color: var(--text-muted);
	}
	.faint {
		color: var(--text-faint);
	}
	.error {
		color: var(--danger);
	}
	.group {
		display: grid;
		gap: 2px;
		margin: 0.8rem 0;
	}
	.choice {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.4rem 0.6rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: transparent;
		color: var(--text);
		text-align: left;
	}
	.choice:hover,
	.choice.on {
		background: var(--bg-hover);
	}
	.choice.on {
		font-weight: 700;
	}
	.tick {
		display: inline-block;
		width: 1.1rem;
	}
	.check {
		display: flex;
		gap: 0.5rem;
		padding: 0.25rem 0.6rem;
	}
	.list {
		display: grid;
		gap: 10px;
		margin: 0.8rem 0;
	}
	.card {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 0.6rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
	}
	.card.col {
		flex-direction: column;
	}
	.what {
		display: grid;
		flex: 1;
		gap: 2px;
	}
	.what p {
		margin: 4px 0;
	}
	.grow {
		flex: 1;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-top: 0.3rem;
	}
	.link {
		word-break: break-all;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 1rem;
	}
</style>
