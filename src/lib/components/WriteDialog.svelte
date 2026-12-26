<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { dmPath } from '../logic/routes';
	import { GROUP_FULL, MAX_OTHERS, lookupProblem, parseAddress, startProblem, suggestions, targetProblem, within, type Lookup } from '../logic/write';
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	/** "Write to somebody": one person opens or starts the conversation, several start a group. */
	const app = useApp();
	let open = $state(false);
	let query = $state('');
	let chosen = $state<string[]>([]);
	let name = $state('');
	let error = $state('');
	let busy = $state(false);
	/** For a screen reader, after a choice. */
	let added = $state('');
	/** Who is being looked up. */
	let looking = $state('');
	/** The conversation is being made: closing the dialog no longer stops it. */
	let starting = $state(false);
	/** Closing or reopening the dialog drops the attempt that runs. */
	let attempt = 0;
	let field = $state<HTMLInputElement>();

	$effect(() => {
		open = app.writing !== null;
		attempt++;
		busy = false;
		looking = '';
		starting = false;
		if (app.writing === null) return;
		query = app.writing;
		chosen = [];
		name = '';
		error = '';
		added = '';
	});
	$effect(() => {
		if (!open && app.writing !== null) app.writing = null;
	});

	const typed = $derived(parseAddress(query));
	const found = $derived(open ? suggestions(Object.values(app.users), { me: app.me?.id ?? '', blocked: app.blocked, chosen, query }) : []);
	const targets = $derived(typed && !chosen.includes(typed) ? [...chosen, typed] : chosen);
	const nameOf = (id: string) => app.users[id]?.displayName ?? id;

	// The button that had the focus is gone or disabled: back to the address.
	function choose(id: string) {
		field?.focus();
		if (chosen.length >= MAX_OTHERS && !chosen.includes(id)) {
			error = GROUP_FULL;
			return;
		}
		if (!chosen.includes(id)) chosen = [...chosen, id];
		added = `${nameOf(id)} added`;
		query = '';
		error = '';
	}

	function remove(id: string) {
		field?.focus();
		chosen = chosen.filter((c) => c !== id);
		added = `${nameOf(id)} removed`;
		error = '';
	}

	/** Why the conversation cannot start with these, or `null`. */
	async function problem(ids: string[]): Promise<string | null> {
		const own = targetProblem(ids, { me: app.me?.id ?? '', blocked: app.blocked, nameOf });
		if (own) return own;
		const answers = await Promise.all(ids.map((id) => within<Lookup>(app.backend.lookupAccount(id), 10_000, 'unreachable')));
		return answers.map((a, i) => lookupProblem(a, ids[i])).find((why) => why !== null) ?? null;
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		error = '';
		if (query.trim() && !typed) {
			if (found.length === 1) choose(found[0].id);
			else error = 'Enter an address like name@server.';
			return;
		}
		const ids = targets;
		if (!ids.length) return;
		const mine = ++attempt;
		busy = true;
		looking = ids.map(nameOf).join(', ');
		try {
			const why = await problem(ids);
			if (mine !== attempt) return;
			if (why) {
				error = why;
				return;
			}
			const dm = await app.writeChoosing(ids, ids.length > 1 ? name : undefined, {
				wanted: () => mine === attempt,
				starting: () => (starting = true)
			});
			if (!dm || mine !== attempt) return;
			open = false;
			app.navOpen = false;
			await goto(dmPath(dm.id));
		} catch (err) {
			if (mine === attempt) error = startProblem(err);
		} finally {
			if (mine === attempt) {
				busy = false;
				looking = '';
				starting = false;
			}
		}
	}
</script>

<Dialog pop bind:open title="Write to somebody">
	<form onsubmit={submit}>
		{#if chosen.length}
			<ul class="chosen" aria-label="To">
				{#each chosen as id (id)}
					<li><button type="button" class="btn" aria-label="Remove {nameOf(id)}" onclick={() => remove(id)}>{nameOf(id)} ×</button></li>
				{/each}
			</ul>
		{/if}
		<div class="field">
			<label for="write-address">Address</label>
			<div class="row">
				<!-- svelte-ignore a11y_autofocus -->
				<input id="write-address" class="input" bind:this={field} bind:value={query} placeholder="name@server" autofocus autocomplete="off" autocapitalize="off" spellcheck="false" />
				<button type="button" class="btn" disabled={!typed} onclick={() => typed && choose(typed)}>Add another</button>
			</div>
		</div>
		{#if found.length}
			<ul class="found" aria-label="People you know">
				{#each found as p (p.id)}
					<li><button type="button" onclick={() => choose(p.id)}><span>{p.displayName}</span><small>{p.id}</small></button></li>
				{/each}
			</ul>
		{/if}
		{#if targets.length > 1}
			<div class="field">
				<label for="write-name">Group name (optional)</label>
				<input id="write-name" class="input" bind:value={name} maxlength="100" autocomplete="off" />
			</div>
		{/if}
		<p class="status" role="status">{starting ? 'Starting the conversation…' : looking ? `Looking up ${looking}…` : added}</p>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<button class="btn primary" disabled={busy || (!query.trim() && !chosen.length)}>{targets.length > 1 ? 'Start group' : 'Write'}</button>
	</form>
</Dialog>

<style>
	form {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: minmax(0, 1fr);
	}
	.row {
		display: flex;
		gap: 0.5rem;
	}
	.row .input {
		flex: 1;
		min-width: 0;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.chosen {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.found {
		max-height: 12rem;
		overflow-y: auto;
	}
	.found button {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		width: 100%;
		padding: 0.4rem 0.6rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.found button:hover {
		background: var(--bg-hover);
	}
	small {
		overflow: hidden;
		color: var(--text-muted);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.status {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.status:empty {
		position: absolute;
	}
	.error {
		margin: 0;
		color: var(--danger);
	}
</style>
