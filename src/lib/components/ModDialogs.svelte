<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The menu on a user with the mod actions, its confirmation, and "Report a message" (desktop
	`view_usermenu.rs`, `view/dialog/`). State: `ManageState`; the lines: `logic/usermenu.ts`. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import { dmPath } from '../logic/routes';
	import { REPORT_REASONS } from '../logic/modtabs.svelte';
	import { domainOfAddress, otherServer } from '../logic/operator';
	import { NO_PERMS } from '../logic/moderation';
	import { confirmWords, itemLabel, items, subjectOf, type Item } from '../logic/usermenu';
	import { voiceItemLabel, voiceItems, type VoiceItem } from '../logic/voice';
	import Dialog from './Dialog.svelte';

	const app = useApp();
	const m = app.manage;

	const menu = $derived(m.userMenu);
	const lines = $derived.by(() => {
		if (!menu || !app.me) return [];
		const c = menu.community;
		const r = c ? app.roster[c] : undefined;
		return items(
			subjectOf({
				me: app.me.id,
				user: menu.user,
				owner: c ? app.communities.find((x) => x.id === c)?.ownerId : undefined,
				roles: r?.roles ?? [],
				members: r?.members ?? [],
				perms: c ? app.permsOf(c) : NO_PERMS,
				inCommunity: !!c,
				blocked: app.isBlocked(menu.user),
				foreign: !!serverOfUser(menu.user)
			})
		);
	});
	/** The server of somebody from another one, else `null`. */
	const serverOfUser = (id: string) => otherServer(app.users[id]?.handle ?? id, app.me?.handle);
	/** Moderator lines for someone in a voice room of this community (server mute, move, disconnect). */
	const voiceSubject = $derived.by(() => {
		if (!menu?.community || !app.me) return null;
		return app.voice.subjectOf(menu.user, app.me.id, app.structure[menu.community]?.voice ?? [], app.permsOf(menu.community));
	});
	const voiceLines = $derived(voiceSubject ? voiceItems(voiceSubject) : []);
	async function pickVoice(item: VoiceItem) {
		const mm = m.userMenu;
		const s = voiceSubject;
		m.userMenu = null;
		if (mm && s) await app.voice.moderate(s, item, mm.user);
	}
	// Keeps the menu inside the window.
	const left = $derived(menu ? Math.max(8, Math.min(menu.x, (typeof window === 'undefined' ? 1000 : window.innerWidth) - 200)) : 0);
	const top = $derived(menu ? Math.max(8, Math.min(menu.y, (typeof window === 'undefined' ? 800 : window.innerHeight) - (lines.length + voiceLines.length + 1) * 32 - 16)) : 0);

	async function pick(item: Item) {
		const mm = m.userMenu;
		if (!mm || !lines.some((l) => l.kind === item.kind && (l.kind !== 'timeout' || (item.kind === 'timeout' && l.seconds === item.seconds)))) {
			m.userMenu = null;
			return;
		}
		const name = app.shownIn(mm.community ?? mm.conversationId, mm.user).name;
		m.userMenu = null;
		switch (item.kind) {
			case 'profile':
			case 'roles':
				app.openProfile(mm.user, mm.community ?? undefined, mm.conversationId, { left: mm.x, top: mm.y, right: mm.x, bottom: mm.y });
				break;
			case 'message': {
				try {
					const dm = await app.messageChoosing(mm.user);
					if (dm) app.lanes.openPlace({ community: null, channel: dm.id }, 'auto');
				} catch (e) {
					app.error = e instanceof Error ? e.message : String(e);
				}
				break;
			}
			case 'block':
				app.askBlock(mm.user, mm.community ?? mm.conversationId);
				break;
			case 'unblock':
				await app.unblock(mm.user);
				break;
			case 'reportServer': {
				const domain = serverOfUser(mm.user);
				if (domain) m.openServerReport(domain);
				break;
			}
			case 'mention':
				app.mentionRequest = { name, n: (app.mentionRequest?.n ?? 0) + 1 };
				break;
			case 'timeout':
				if (mm.community) m.askMod(mm.community, mm.user, { kind: 'timeout', name, seconds: item.seconds });
				break;
			case 'kick':
			case 'ban':
				if (mm.community) m.askMod(mm.community, mm.user, { kind: item.kind, name });
				break;
		}
	}

	const confirm = $derived(m.modConfirm);
	const words = $derived(confirm ? confirmWords(confirm.target) : null);
	const report = $derived(m.reporting);
	const serverReport = $derived(m.reportingServer);

	// The list may have changed on another device.
	$effect(() => {
		if (menu) void app.loadBlocks();
	});

	$effect(() => {
		if (!m.modNote) return;
		const t = setTimeout(() => (m.modNote = null), 6000);
		return () => clearTimeout(t);
	});
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (m.userMenu = null)} />

{#if menu && lines.length}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="backdrop" onclick={() => (m.userMenu = null)} oncontextmenu={(e) => (e.preventDefault(), (m.userMenu = null))}>
		<div class="menu" role="menu" tabindex="-1" aria-label="Menu for {app.shownIn(menu.community ?? menu.conversationId, menu.user).name}" style:left="{left}px" style:top="{top}px" onclick={(e) => e.stopPropagation()}>
			<small>{app.shownIn(menu.community ?? menu.conversationId, menu.user).name}</small>
			{#each lines as it (it.kind + (it.kind === 'timeout' ? it.seconds : ''))}
				<button role="menuitem" class:danger={it.kind === 'kick' || it.kind === 'ban' || it.kind === 'block'} onclick={() => pick(it)}>{itemLabel(it)}</button>
			{/each}
			{#each voiceLines as it (it.kind + (it.kind === 'move' ? it.to : ''))}
				<button role="menuitem" class:danger={it.kind === 'disconnect'} onclick={() => pickVoice(it)}>{voiceItemLabel(it, voiceSubject!)}</button>
			{/each}
		</div>
	</div>
{/if}

<Dialog bind:open={() => !!m.modConfirm, (v) => { if (!v) m.modConfirm = null; }} title={words?.title ?? 'Confirm'}>
	{#if confirm && words}
		<p class="muted">{words.body}</p>
		<label class="field">
			<span class="muted">Reason (optional)</span>
			<input class="input" aria-label="Reason" bind:value={confirm.reason} autocomplete="off" />
		</label>
		{#if confirm.error}<p class="error" role="alert">{confirm.error}</p>{/if}
		<div class="row">
			<button class="btn" onclick={() => (m.modConfirm = null)}>Cancel</button>
			<button class="btn danger" disabled={confirm.busy} onclick={() => m.confirmMod()}>{confirm.busy ? 'Working...' : words.button}</button>
		</div>
	{/if}
</Dialog>

<Dialog bind:open={() => !!m.reporting, (v) => { if (!v) m.reporting = null; }} title="Report this message">
	{#if report}
		<p class="muted">The moderators of this community see the message, as its author signed it, and what you write here.</p>
		{@render why(report)}
		<div class="row">
			<button class="btn" onclick={() => (m.reporting = null)}>Cancel</button>
			<button class="btn primary" disabled={report.busy} onclick={() => m.submitReport()}>{report.busy ? 'Working...' : 'Report'}</button>
		</div>
	{/if}
</Dialog>

<Dialog bind:open={() => !!m.reportingServer, (v) => { if (!v) m.reportingServer = null; }} title="Report this server">
	{#if serverReport}
		<p><strong class="domain">{serverReport.domain}</strong></p>
		<p class="muted">Goes to the administrator of {domainOfAddress(app.me?.handle ?? '') || 'this server'}.</p>
		{@render why(serverReport)}
		<div class="row">
			<button class="btn" onclick={() => (m.reportingServer = null)}>Cancel</button>
			<button class="btn primary" disabled={serverReport.busy} onclick={() => m.submitServerReport()}>{serverReport.busy ? 'Working...' : 'Report'}</button>
		</div>
	{/if}
</Dialog>

{#snippet why(form: { reason: number; comment: string; error: string | null })}
	<fieldset>
		<legend class="muted">Why</legend>
		{#each REPORT_REASONS as [key, label], i (key)}
			<label><input type="radio" name="report-reason" checked={form.reason === i} onchange={() => (form.reason = i)} /> {label}</label>
		{/each}
	</fieldset>
	<label class="field">
		<span class="muted">Comment (optional)</span>
		<textarea class="input" rows="3" aria-label="Comment" bind:value={form.comment}></textarea>
	</label>
	{#if form.error}<p class="error" role="alert">{form.error}</p>{/if}
{/snippet}

{#if m.modNote}
	<div class="toast" role="status">
		<span>{m.modNote}</span>
		<button class="icon-btn" aria-label="Dismiss" onclick={() => (m.modNote = null)}>×</button>
	</div>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 60;
	}
	.menu {
		position: fixed;
		width: 190px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 6px;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		background: var(--bg-sidebar);
		box-shadow: var(--shadow);
	}
	.menu small {
		padding: 2px 8px;
		color: var(--text-faint);
		font-weight: 600;
	}
	.menu button {
		padding: 5px 10px;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text);
		text-align: left;
	}
	.menu button:hover {
		background: var(--bg-hover);
	}
	.menu button.danger {
		color: var(--danger);
	}
	.muted {
		color: var(--text-muted);
		margin-top: 0;
	}
	.error {
		color: var(--danger);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		margin-top: 0.75rem;
	}
	fieldset {
		border: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.row {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 1rem;
	}
	.domain {
		overflow-wrap: anywhere;
	}
	.toast {
		position: fixed;
		left: 50%;
		bottom: 72px;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.6rem 1rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-sidebar);
		border: 1px solid var(--border);
		z-index: 70;
	}
</style>
