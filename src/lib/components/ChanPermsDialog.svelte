<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Permissions dialog of a channel or category (desktop `view_chanperms.rs`). The state is
	`ChanPermsEditor`; opening and saving are in `ManageState`. -->
<script lang="ts">
	import { useApp } from '../state/context';
	import { CHANNEL_SCOPE, VIEW_CHANNEL, canView, memberViewers, setPrivate, setTri, subjects, tri, type Kind, type Tri } from '../logic/chanperms.svelte';
	import { GROUPS } from '../logic/roles.svelte';
	import Dialog from './Dialog.svelte';

	const app = useApp();
	const m = app.manage;
	const open = $derived(m.chanPerms);
	const e = $derived(open?.editor);
	const what = $derived(e?.category ? 'category' : 'channel');
	const list = $derived(e?.effective ?? []);
	const perms = GROUPS.flatMap((g) => g.perms).filter((p) => (p.bit & CHANNEL_SCOPE) !== 0n);

	/** The roles and members that can be picked in the advanced part. */
	const chips = $derived.by((): [Kind, string][] => {
		if (!e) return [];
		const v: [Kind, string][] = [['role', e.everyone], ...e.roles.map(([id]): [Kind, string] => ['role', id])];
		const has = (s: [Kind, string]) => v.some((x) => x[0] === s[0] && x[1] === s[1]);
		for (const s of subjects(list)) if (s[0] === 'member' && !has(s)) v.push(s);
		if (e.subject && !has(e.subject)) v.push(e.subject);
		return v;
	});

	function pickMember(fid: string) {
		if (!e) return;
		if (e.picking === 'viewer') e.setMemberView(fid, true);
		else if (e.picking === 'subject') e.subject = ['member', fid];
		e.picking = null;
		e.filter = '';
	}
	function openPicker(kind: 'viewer' | 'subject') {
		if (!e) return;
		e.picking = kind;
		e.filter = '';
	}
	/** A choice the host would refuse; the one that is made already stays. */
	const locked = (kind: Kind, id: string, bit: bigint, to: Tri) => !!e && !e.may(setTri(list, kind, id, bit, to));
	const lockedView = (kind: Kind, id: string, on: boolean) => locked(kind, id, VIEW_CHANNEL, on ? 'allow' : 'inherit');
	const TRIS: [Tri, string][] = [
		['allow', 'Allow'],
		['inherit', 'Inherit'],
		['deny', 'Deny']
	];
</script>

{#snippet picker()}
	{#if e}
		<div class="picker">
			<input class="input" aria-label="Find a member" placeholder="Find a member" bind:value={e.filter} />
			{#each e.matchingMembers() as [fid, name] (fid)}
				<button class="link" onclick={() => pickMember(fid)}>{name}</button>
			{/each}
			<button class="link small" onclick={() => (e.picking = null)}>Cancel</button>
		</div>
	{/if}
{/snippet}

<Dialog wide bind:open={() => !!m.chanPerms, (v) => { if (!v) m.chanPerms = null; }} title={e ? (e.category ? `Permissions of ${e.name}` : `Permissions of #${e.name}`) : 'Permissions'}>
	{#if e}
		{#if !e.loaded}
			<p class="muted">{e.error ? '' : 'Loading...'}</p>
		{:else}
			{#if e.loaded.hasParent}
				<label class="toggle">
					<input type="checkbox" checked={e.synced} disabled={!e.maySync(!e.synced)} onchange={(ev) => e.setSynced(ev.currentTarget.checked)} />
					Synced with category
				</label>
				<p class="muted">
					{e.synced
						? `Synced with the category ${e.loaded.parentName}: it uses the category's permissions. Changing anything here stops the sync.`
						: `Not synced with the category ${e.loaded.parentName}.`}
				</p>
			{/if}
			<label class="toggle">
				<input type="checkbox" checked={e.private} disabled={!e.may(setPrivate(list, e.everyone, !e.private))} onchange={(ev) => e.setPrivate(ev.currentTarget.checked)} />
				Private {what}
			</label>
			<p class="muted">Only the roles and people chosen below can see this {what}. Admins always can.</p>
			{#if e.private}
				<div class="box">
					<h3>Who can see it</h3>
					{#if e.roles.length === 0}<p class="muted">This community has no roles yet. Make one in Roles.</p>{/if}
					{#each e.roles as [id, name] (id)}
						<label class="toggle">
							<input type="checkbox" checked={canView(list, 'role', id)} disabled={lockedView('role', id, !canView(list, 'role', id))} onchange={(ev) => e.setRoleView(id, ev.currentTarget.checked)} />
							{name}
						</label>
					{/each}
					{#each memberViewers(list) as fid (fid)}
						<div class="line">
							<span>{e.label('member', fid)}</span>
							<button class="link small" disabled={lockedView('member', fid, false)} onclick={() => e.setMemberView(fid, false)}>Remove</button>
						</div>
					{/each}
					{#if e.picking === 'viewer'}
						{@render picker()}
					{:else}
						<button class="btn" onclick={() => openPicker('viewer')}>Add member...</button>
					{/if}
				</div>
			{/if}
			<button class="btn" aria-expanded={e.advanced} onclick={() => (e.advanced = !e.advanced)}>
				Advanced {e.advanced ? '(hide)' : '(show)'}
			</button>
			{#if e.advanced}
				<div class="box">
					<p class="muted">Pick a role or a member, then choose for each permission: allow, leave to the role's own permissions, or deny.</p>
					<div class="chips">
						{#each chips as [kind, id] (kind + id)}
							{@const picked = e.subject?.[0] === kind && e.subject?.[1] === id}
							{@const marked = list.some((o) => o.kind === kind && o.id === id)}
							<button class="chip" class:picked onclick={() => { e.subject = [kind, id]; e.picking = null; }}>
								{e.label(kind, id)}{marked ? ' *' : ''}
							</button>
						{/each}
					</div>
					{#if e.picking === 'subject'}
						{@render picker()}
					{:else}
						<button class="btn" onclick={() => openPicker('subject')}>Add member...</button>
					{/if}
					{#if e.subject}
						{@const [kind, id] = e.subject}
						<div class="line">
							<strong>{e.label(kind, id)}</strong>
							<button class="link small" disabled={!e.may(list.filter((o) => !(o.kind === kind && o.id === id)))} onclick={() => e.clear(kind, id)}>Reset all</button>
						</div>
						{#each perms as p (p.bit)}
							{@const now = tri(list, kind, id, p.bit)}
							<div class="perm" role="group" aria-label={p.label}>
								<div class="what">
									<span>{p.label}</span>
									<small class="muted">{p.help}</small>
								</div>
								<div class="seg">
									{#each TRIS as [to, label]}
										<button class:on={now === to} class:allow={to === 'allow'} class:deny={to === 'deny'} aria-pressed={now === to} disabled={now !== to && locked(kind, id, p.bit, to)} onclick={() => e.setPerm(kind, id, p.bit, to)}>{label}</button>
									{/each}
								</div>
							</div>
						{/each}
					{:else}
						<p class="muted">Nothing picked yet.</p>
					{/if}
				</div>
			{/if}
		{/if}
		{#if e.rights && !e.rights.owner}<p class="muted">Greyed out choices are ones you may not make: you can only change what you may do here yourself, and only deny or take away from roles and people below your highest role.</p>{/if}
		{#if e.error}<p class="error" role="alert">{e.error}</p>{/if}
		<div class="actions">
			<button class="btn" onclick={() => (m.chanPerms = null)}>Cancel</button>
			<button class="btn primary" disabled={!e.loaded || e.busy || e.patch() === null} onclick={() => m.saveChanPerms()}>{e.busy ? 'Saving...' : 'Save'}</button>
		</div>
	{/if}
</Dialog>

<style>
	.muted {
		color: var(--text-muted);
		margin: 0.2rem 0 0.8rem;
	}
	.error {
		color: var(--danger);
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0.3rem 0;
	}
	.box {
		margin: 0.6rem 0;
		padding: 0.8rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		max-height: 22rem;
		overflow-y: auto;
	}
	h3 {
		margin: 0 0 0.4rem;
		font-size: 0.95rem;
	}
	.line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin: 0.4rem 0;
	}
	.link {
		border: 0;
		background: none;
		color: var(--accent);
		text-align: left;
		padding: 0.2rem 0;
	}
	.link.small {
		font-size: 0.8rem;
	}
	.picker {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		margin-top: 0.4rem;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin-bottom: 0.5rem;
	}
	.chip {
		padding: 0.2rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-full);
		background: none;
		color: var(--text);
		font-size: 0.8rem;
	}
	.chip.picked {
		background: var(--accent-soft);
	}
	.perm {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		padding: 0.35rem 0;
		border-top: 1px solid var(--border);
	}
	.what {
		display: flex;
		flex-direction: column;
	}
	.seg {
		display: flex;
		flex: none;
	}
	.seg button {
		padding: 0.25rem 0.6rem;
		border: 1px solid var(--border);
		background: none;
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.seg button:disabled,
	.link:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.seg button.on {
		color: var(--text);
		background: var(--bg-hover);
	}
	.seg button.on.allow {
		background: var(--accent);
		color: var(--accent-text);
	}
	.seg button.on.deny {
		background: var(--danger);
		color: var(--danger-text);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
		margin-top: 1rem;
	}
</style>
