<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	/* The choice of an identity ("Join as", "Show as", ...; desktop `view_profile.rs::choose`) and
	   the dialogs of the Personas section (desktop `view/dialog/persona.rs`). */
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	const app = useApp();
	const p = $derived(app.personas);
	const c = $derived(p.choice);
	const d = $derived(p.dialog);

	const TITLES = { join: 'Join as', create: 'Create as', dm: 'Message as', community: 'Show as', dmShown: 'Show as' } as const;
	const title = $derived(c ? TITLES[c.purpose.kind] : 'Choose an identity');

	let file = $state<File | undefined>();
	$effect(() => {
		if (!d) file = undefined;
	});
	const copy = (text: string) => void navigator.clipboard?.writeText(text).catch(() => {});
</script>

<Dialog pop bind:open={() => !!c, (v) => { if (!v) p.cancel(); }} {title}>
	{#if c}
		<p class="muted">Which of your identities should it be? Others only see a persona where you choose it.</p>
		<div class="group" role="radiogroup" aria-label="Identity">
			<button class="choice" class:on={c.selected === null} role="radio" aria-checked={c.selected === null} onclick={() => p.pick(null)}>
				<span class="tick">{c.selected === null ? '●' : '○'}</span>Your account
			</button>
			{#each c.personas as x (x.pid)}
				<button class="choice" class:on={c.selected === x.pid} role="radio" aria-checked={c.selected === x.pid} onclick={() => p.pick(x.pid)}>
					<span class="tick">{c.selected === x.pid ? '●' : '○'}</span>{x.displayName || x.pid}
					<small class="muted">@{x.pid}</small>
				</button>
			{/each}
		</div>
		<div class="actions">
			<button class="btn" onclick={() => p.cancel()}>Cancel</button>
			<button class="btn primary" onclick={() => p.confirm()}>Continue</button>
		</div>
	{/if}
</Dialog>

<Dialog
	bind:open={() => !!d, (v) => { if (!v) p.dialog = null; }}
	title={!d ? '' : d.kind === 'new' ? (d.secret ? 'Persona created' : 'New persona') : d.kind === 'edit' ? 'Edit persona' : d.kind === 'delete' ? 'Delete this persona?' : d.banner ? `Banner of persona ${d.pid}` : `Picture of persona ${d.pid}`}
>
	{#if d?.kind === 'new' && d.secret}
		<p class="muted">This is the persona's secret. Give it to the people who may look the persona up. It is shown only now.</p>
		<code class="secret" data-testid="persona-secret">{d.secret}</code>
		<div class="actions">
			<button class="btn" onclick={() => copy(d.secret ?? '')}>Copy</button>
			<button class="btn primary" onclick={() => (p.dialog = null)}>I saved it</button>
		</div>
	{:else if d}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void p.submit(file);
			}}
		>
			{#if d.kind === 'new'}
				<p class="muted">A persona is another side of you with its own name. Others only see it where you choose to show it.</p>
				<div class="field">
					<label for="persona-id">ID, like work</label>
					<!-- svelte-ignore a11y_autofocus -->
					<input id="persona-id" class="input" bind:value={d.id} autofocus autocomplete="off" />
				</div>
				<div class="field">
					<label for="persona-name">Display name (optional)</label>
					<input id="persona-name" class="input" bind:value={d.name} autocomplete="off" />
				</div>
			{:else if d.kind === 'edit'}
				<div class="field">
					<label for="persona-name">Display name</label>
					<!-- svelte-ignore a11y_autofocus -->
					<input id="persona-name" class="input" bind:value={d.name} autofocus autocomplete="off" />
				</div>
				<div class="field">
					<label for="persona-bio">Bio</label>
					<textarea id="persona-bio" class="input" rows="4" bind:value={d.bio}></textarea>
				</div>
			{:else if d.kind === 'delete'}
				<p class="muted">{d.pid} goes away. Its ID can be used again later.</p>
			{:else}
				<p class="muted">PNG, JPEG or WebP, up to 2 MB. Only places that show this persona see it.</p>
				<input id="persona-file" type="file" accept="image/png,image/jpeg,image/webp" onchange={(e) => (file = e.currentTarget.files?.[0])} />
			{/if}
			{#if d.error}<p class="error" role="alert">{d.error}</p>{/if}
			<div class="actions">
				<button type="button" class="btn" onclick={() => (p.dialog = null)}>Cancel</button>
				<button class="btn {d.kind === 'delete' ? 'danger' : 'primary'}" disabled={d.busy}>
					{d.kind === 'new' ? 'Create' : d.kind === 'edit' ? 'Save' : d.kind === 'delete' ? 'Delete' : 'Use this picture'}
				</button>
			</div>
		</form>
	{/if}
</Dialog>

<style>
	.muted {
		color: var(--text-muted);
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
	.secret {
		display: block;
		padding: 0.8rem;
		border-radius: var(--h-radius-sm);
		background: var(--bg-hover);
		overflow-wrap: anywhere;
	}
</style>
