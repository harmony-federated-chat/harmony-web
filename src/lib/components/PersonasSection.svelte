<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	/* The Personas list of the Settings page "Personas" (desktop `view/settings.rs`); its dialogs are in
	   `PersonaDialogs.svelte`. */
	import { personaSeed } from '../logic/personas';
	import { useApp } from '../state/context';
	import Avatar from './Avatar.svelte';

	const app = useApp();
	const p = $derived(app.personas);
	$effect(() => {
		void p.load();
	});
</script>

<h1>Personas</h1>
<p class="muted">Other sides of you, each with its own name and picture. Others only see a persona where you choose it.</p>
{#if p.error}<p class="error" role="alert">{p.error}</p>{/if}
{#if p.list && p.list.length === 0}
	<p class="muted">No personas yet.</p>
{/if}
<ul class="list">
	{#each p.list ?? [] as x (x.pid)}
		<li class="card" data-testid="persona-{x.pid}">
			<div class="who">
				{#key p.version}
					<Avatar id={personaSeed(x.pid)} name={x.displayName || x.pid} size={40} picture={app.meId && x.avatar ? { user: app.meId, image: x.avatar } : undefined} />
				{/key}
				<div>
					<strong>{x.displayName || x.pid}</strong>
					<div class="muted">@{x.pid}</div>
					{#if x.bio}<div class="muted">{x.bio}</div>{/if}
				</div>
			</div>
			<div class="row">
				<button class="btn" onclick={() => p.openPicture(x.pid, false)}>Picture</button>
				<button class="btn" onclick={() => p.openPicture(x.pid, true)}>Banner</button>
				<button class="btn" onclick={() => p.openEdit(x)}>Edit</button>
				<button class="btn danger" onclick={() => p.openDelete(x.pid)}>Delete</button>
			</div>
		</li>
	{/each}
</ul>
<div class="row"><button class="btn" onclick={() => p.openNew()}>New persona</button></div>

<style>
	.muted {
		color: var(--text-muted);
	}
	.error {
		color: var(--danger);
	}
	.who {
		display: flex;
		gap: 0.7rem;
		align-items: center;
	}
	.row {
		display: flex;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.list {
		list-style: none;
		padding: 0;
		display: grid;
		gap: 0.5rem;
	}
	.card {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.8rem;
		flex-wrap: wrap;
	}
</style>
