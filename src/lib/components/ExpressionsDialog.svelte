<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- "Emoji & stickers" of a community (desktop `view_expressions::tab`, the Moderation screen's tab):
	add, rename and delete. The pictures are public and not encrypted. -->
<script lang="ts">
	import { useApp } from '../state/context';
	import { DESCRIPTION_MAX, EMOJI_BYTES, STICKER_BYTES, suggestName, typedName } from '../logic/expressions';
	import Dialog from './Dialog.svelte';
	import ExprPicture from './ExprPicture.svelte';

	const app = useApp();
	let kind = $state<'emoji' | 'sticker'>('emoji');
	let name = $state('');
	let description = $state('');
	let file = $state<File | null>(null);
	let preview = $state<string | null>(null);
	let busy = $state(false);
	let notice = $state<string | null>(null);
	let editing = $state<{ id: string; name: string; description: string } | null>(null);
	let confirmDelete = $state<string | null>(null);

	const community = $derived(app.expressionsOpen);
	const have = $derived((community && app.expressions[community]) || { emoji: [], stickers: [] });
	const limit = $derived(kind === 'emoji' ? EMOJI_BYTES : STICKER_BYTES);

	// The dialog is open while `app.expressionsOpen` names a community; closing clears it.
	function setOpen(v: boolean) {
		if (v) return;
		app.expressionsOpen = null;
		editing = confirmDelete = notice = null;
	}

	function choose(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		if (!f) return;
		if (preview) URL.revokeObjectURL(preview);
		file = f;
		preview = URL.createObjectURL(f);
		if (!name.trim()) name = suggestName(f.name);
		notice = null;
	}

	function forget() {
		if (preview) URL.revokeObjectURL(preview);
		file = preview = null;
		name = description = '';
	}

	async function run(job: Promise<string>, done?: () => void) {
		busy = true;
		const note = await job;
		busy = false;
		notice = note;
		if (!/^(Added|Renamed|Saved|Deleted)/.test(note)) return;
		done?.();
	}

	function add() {
		if (!community || busy) return;
		if (!file) {
			notice = 'Choose a picture first.';
			return;
		}
		const f = file;
		void run(kind === 'emoji' ? app.createEmoji(community, name, f) : app.createSticker(community, name, description, f), forget);
	}

	function save() {
		if (!community || !editing) return;
		const e = editing;
		void run(kind === 'emoji' ? app.renameEmoji(community, e.id, e.name) : app.updateSticker(community, e.id, e.name, e.description), () => (editing = null));
	}

	function remove(id: string) {
		if (confirmDelete !== id) {
			confirmDelete = id;
			return;
		}
		confirmDelete = null;
		if (community) void run(app.deleteExpression(community, kind, id));
	}
</script>

<Dialog bind:open={() => !!app.expressionsOpen, setOpen} title="Emoji & stickers">
	{#if community}
		<p class="muted">
			Everyone who can see this community, and its server, can see these. The pictures are public and not encrypted. Use them in messages and reactions as :name:.
		</p>
		<div class="tabs">
			<button type="button" class:on={kind === 'emoji'} onclick={() => ((kind = 'emoji'), (editing = null))}>Emoji ({have.emoji.length})</button>
			<button type="button" class:on={kind === 'sticker'} onclick={() => ((kind = 'sticker'), (editing = null))}>Stickers ({have.stickers.length})</button>
		</div>

		<form
			onsubmit={(e) => {
				e.preventDefault();
				add();
			}}
		>
			{#if preview}<img class="preview" src={preview} alt="Chosen file" />{:else}<span class="muted">No picture</span>{/if}
			<label class="file">
				Choose picture
				<input type="file" accept="image/png,image/gif,image/webp" onchange={choose} />
			</label>
			<small class="muted">PNG, GIF or WebP, up to {limit / 1024} KB.</small>
			<input
				class="input"
				aria-label="Name"
				placeholder={kind === 'emoji' ? 'Name, like party_parrot' : 'Name, like wave'}
				value={name}
				oninput={(e) => (name = typedName(e.currentTarget.value))}
			/>
			{#if kind === 'sticker'}
				<input class="input" aria-label="Description" placeholder="What it shows (optional, up to {DESCRIPTION_MAX} characters)" bind:value={description} />
			{/if}
			<button class="btn primary" type="submit" disabled={busy}>{busy ? 'Adding...' : 'Add'}</button>
		</form>
		{#if notice}<p class="notice" role="status">{notice}</p>{/if}

		<ul class="list" aria-label={kind === 'emoji' ? 'Custom emoji' : 'Stickers'}>
			{#each kind === 'emoji' ? have.emoji : have.stickers as x (x.id)}
				<li>
					<ExprPicture {community} id={x.id} label={x.name} size={32} />
					{#if editing?.id === x.id}
						<input class="input" aria-label="Name" value={editing.name} oninput={(e) => editing && (editing.name = typedName(e.currentTarget.value))} />
						{#if kind === 'sticker'}<input class="input" aria-label="What it shows" bind:value={editing.description} />{/if}
						<button class="btn" onclick={save}>Save</button>
						<button class="btn" onclick={() => (editing = null)}>Cancel</button>
					{:else}
						<span class="grow">:{x.name}:{#if x.animated} <small class="muted">animated</small>{/if}</span>
						<button
							class="btn"
							onclick={() => (editing = { id: x.id, name: x.name, description: 'description' in x ? String(x.description) : '' })}
							aria-label="Rename {x.name}">Rename</button
						>
						<button class="btn" onclick={() => remove(x.id)} aria-label="Delete {x.name}">{confirmDelete === x.id ? 'Really delete?' : 'Delete'}</button>
					{/if}
				</li>
			{:else}
				<li class="muted">{kind === 'emoji' ? 'No custom emoji yet.' : 'No stickers yet.'}</li>
			{/each}
		</ul>
	{/if}
</Dialog>

<style>
	.muted {
		color: var(--text-muted);
	}
	.tabs {
		display: flex;
		gap: 0.25rem;
		margin: 0.5rem 0;
	}
	.tabs button {
		border: 0;
		border-radius: 6px;
		padding: 0.25rem 0.7rem;
		background: none;
		color: inherit;
		cursor: pointer;
	}
	.tabs .on {
		background: var(--bg-hover);
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.preview {
		width: 64px;
		height: 64px;
		object-fit: contain;
	}
	.list {
		list-style: none;
		margin: 0.75rem 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.list li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.grow {
		flex: 1;
	}
	.notice {
		margin: 0.4rem 0 0;
	}
</style>
