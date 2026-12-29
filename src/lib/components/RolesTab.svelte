<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Roles tab of the Moderate screen (desktop `view_roles.rs`). State: `RolesTab` (logic/roles.svelte.ts). -->
<script lang="ts">
	import type { RolesTab } from '../logic/roles.svelte';
	import { GROUPS, PALETTE, canEdit, canGrant, hexOf, isEveryone, moved } from '../logic/roles.svelte';

	let { tab }: { tab: RolesTab } = $props();
	/** Without room for both, the list or the chosen role shows; this is the role. */
	let open = $state(false);
	const selected = $derived(tab.selectedRole());
	const draft = $derived(selected ? tab.draftOf(selected) : null);
	const editable = $derived(!!selected && canEdit(tab.set, selected) && !tab.busy);
	const everyone = $derived(!!selected && isEveryone(tab.set, selected));
	const css = (c: [number, number, number] | null) => (c ? `rgb(${c[0]} ${c[1]} ${c[2]})` : 'var(--text-faint)');
</script>

<h3>Roles</h3>
<p class="muted">Roles give people a colour and permissions. A role can only be changed by people whose highest role is above it.</p>
{#if tab.notice}<p class="notice" role="status">{tab.notice}</p>{/if}
<div class="room">
<div class="cols" class:open={open && !!selected}>
	<ul class="list" aria-label="Roles">
		{#each tab.set.roles as r (r.id)}
			<li class="item" class:selected={tab.selected === r.id}>
				<button class="role" onclick={() => (tab.select(r.id), (open = true))} aria-pressed={tab.selected === r.id}>
					<span class="dot" style:background={css(r.color)}></span>
					<span class="who">
						<span>{r.name}{tab.dirty(r) ? '  •' : ''}</span>
						<small class="muted">{isEveryone(tab.set, r) ? 'Everyone, always' : !canEdit(tab.set, r) ? 'Above your role: read only' : ''}</small>
					</span>
				</button>
				{#if !isEveryone(tab.set, r)}
					<span class="arrows">
						<button class="icon-btn small" aria-label="Move {r.name} up" disabled={tab.busy || !moved(tab.set, r.id, true)} onclick={() => tab.move(r.id, true)}>↑</button>
						<button class="icon-btn small" aria-label="Move {r.name} down" disabled={tab.busy || !moved(tab.set, r.id, false)} onclick={() => tab.move(r.id, false)}>↓</button>
					</span>
				{/if}
			</li>
		{/each}
		<li class="new">
			<small class="muted">New role</small>
			<form
				onsubmit={(e) => {
					e.preventDefault();
					tab.create();
				}}
			>
				<input class="input" aria-label="New role name" placeholder="Name, like Helpers" bind:value={tab.newName} />
				<button class="btn" disabled={tab.busy}>Add</button>
			</form>
		</li>
	</ul>

	{#if selected && draft}
		<div class="editor">
			<button class="btn back" onclick={() => (open = false)}>‹ All roles</button>
			<h4>{selected.name}</h4>
			{#if !canEdit(tab.set, selected)}
				<p class="muted">This role is at or above your highest role, so you can look but not change it.</p>
			{:else}
				<div class="bar">
					<button class="btn primary" disabled={!tab.dirty(selected) || tab.busy} onclick={() => tab.save()}>{tab.busy ? 'Saving...' : 'Save'}</button>
					<button class="btn" disabled={!tab.dirty(selected) || tab.busy} onclick={() => tab.discard()}>Discard</button>
					{#if !everyone}
						{#if tab.confirmDelete === selected.id}
							<span class="muted">Members lose this role.</span>
							<button class="btn" onclick={() => tab.cancelDelete()}>Keep it</button>
							<button class="btn danger" disabled={tab.busy} onclick={() => tab.delete()}>Delete</button>
						{:else}
							<button class="btn" disabled={tab.busy} onclick={() => tab.askDelete()}>Delete role</button>
						{/if}
					{/if}
				</div>
			{/if}
			{#if everyone}
				<p class="muted">@everyone can't be renamed or deleted. It is what every member has.</p>
			{:else}
				<div class="field">
					<label for="role-name">Name</label>
					<input id="role-name" class="input" placeholder="Role name" value={draft.name} oninput={(e) => tab.setName(e.currentTarget.value)} disabled={!editable} />
				</div>
				<div class="field">
					<label for="role-color">Colour</label>
					<div class="colors">
						<input id="role-color" class="input hex" placeholder="#5a8dee" value={draft.color} oninput={(e) => tab.setColor(e.currentTarget.value)} disabled={!editable} />
						{#each PALETTE as rgb}
							<button class="swatch" class:on={hexOf(rgb) === draft.color} style:background={css(rgb)} aria-label="Colour {hexOf(rgb)}" disabled={!editable} onclick={() => tab.setPalette(rgb)}></button>
						{/each}
						<button class="btn" disabled={!editable} onclick={() => tab.setColor('')}>No colour</button>
					</div>
				</div>
				<label class="check"><input type="checkbox" checked={draft.hoist} disabled={!editable} onchange={(e) => tab.setHoist(e.currentTarget.checked)} /> Show members separately in the member list</label>
				<label class="check"><input type="checkbox" checked={draft.mentionable} disabled={!editable} onchange={(e) => tab.setMentionable(e.currentTarget.checked)} /> Anyone can mention this role</label>
			{/if}
			<h4>Permissions</h4>
			{#each GROUPS as g (g.title)}
				<h5>{g.title}</h5>
				{#each g.perms as p (p.bit)}
					{@const on = (draft.permissions & p.bit) !== 0n}
					<label class="check perm">
						<input type="checkbox" checked={on} disabled={!(editable && (on || canGrant(tab.set, p.bit)))} onchange={(e) => tab.setPerm(p.bit, e.currentTarget.checked)} />
						<span>
							{p.label}{#if p.danger}<small class="danger powerful">Powerful</small>{/if}
							<small class="muted block">{p.help}</small>
						</span>
					</label>
				{/each}
			{/each}
			{#if canEdit(tab.set, selected)}
				<p class="muted">Greyed-out permissions are ones you don't have yourself, so you can't give them.</p>
			{/if}
		</div>
	{:else}
		<p class="muted">Choose a role.</p>
	{/if}
</div>
</div>

<style>
	.powerful {
		margin-left: 0.4rem;
	}
	h3,
	h4,
	h5 {
		margin: 0.4rem 0;
	}
	h5 {
		color: var(--text-faint);
		font-size: 0.75rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		margin-top: 0.9rem;
	}
	.muted {
		color: var(--text-muted);
	}
	.block {
		display: block;
	}
	.danger {
		color: var(--danger);
		font-weight: 600;
	}
	.notice {
		padding: 0.4rem 0.7rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
	}
	.cols {
		display: flex;
		gap: 1.5rem;
		align-items: flex-start;
	}
	.list {
		flex: none;
		width: 17rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		border-radius: var(--h-radius-sm);
	}
	.arrows {
		display: flex;
		padding-right: 0.3rem;
		flex: none;
	}
	.icon-btn.small {
		width: 1.5rem;
		height: 1.5rem;
	}
	.icon-btn:disabled {
		opacity: 0.3;
	}
	.role {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 0.5rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text);
		text-align: left;
	}
	.item.selected,
	.item:hover {
		background: var(--bg-hover);
	}
	.who {
		min-width: 0;
		overflow-wrap: anywhere;
		display: flex;
		flex-direction: column;
	}
	.dot {
		width: 0.8rem;
		height: 0.8rem;
		border-radius: 50%;
		flex: none;
	}
	.new {
		margin-top: 0.8rem;
	}
	.new form {
		display: flex;
		gap: 0.4rem;
	}
	.editor {
		flex: 1;
		min-width: 0;
	}
	.back {
		display: none;
	}
	.room {
		container-type: inline-size;
	}
	@container (max-width: 34rem) {
		.list {
			flex: 1;
			width: auto;
			min-width: 0;
		}
		.cols.open .list,
		.cols:not(.open) .editor {
			display: none;
		}
		.back {
			display: inline-block;
		}
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 0.8rem;
	}
	.colors {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.hex {
		width: 7rem;
	}
	.swatch {
		width: 1.2rem;
		height: 1.2rem;
		border: 2px solid transparent;
		border-radius: 50%;
	}
	.swatch.on {
		border-color: var(--text);
	}
	.check {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		margin: 0.3rem 0;
	}
	.perm span {
		display: block;
	}
</style>
