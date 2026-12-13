<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Auto-moderation tab of the Moderate screen (desktop `view_moderation.rs`, `rules`). -->
<script lang="ts">
	import type { RulesTab } from '../logic/modtabs.svelte';

	let { tab }: { tab: RulesTab } = $props();
	const does = (r: { block: boolean; flag: boolean }) => (r.block && r.flag ? 'blocks and reports' : r.block ? 'blocks' : 'reports');
</script>

<h3>Auto-moderation</h3>
<p class="muted">
	Words and patterns the community's apps look for. The rules are encrypted: the server never sees them. Senders' apps refuse blocked messages, and moderators' apps report matches.
</p>
{#if tab.notice}<p class="note" role="status">{tab.notice}</p>{/if}
<ul aria-label="Rules">
	{#each tab.rules as r, i (r.id)}
		<li>
			<span class="grow">
				<strong>{r.name}</strong><br />
				<small class="muted">{r.regex ? 'pattern' : 'words'} · {does(r)} · {r.patterns.join(', ')}</small>
			</span>
			<button class="btn" aria-label="Remove {r.name}" onclick={() => tab.remove(i)}>Remove</button>
		</li>
	{/each}
</ul>
<h4>New rule</h4>
<form
	onsubmit={(e) => {
		e.preventDefault();
		tab.add();
	}}
>
	<input class="input" aria-label="Rule name" placeholder="Name, like No ads" bind:value={tab.newName} />
	<textarea class="input" aria-label="Patterns" rows="3" placeholder="Patterns, one per line (use one rule per theme)" bind:value={tab.newPatterns}></textarea>
	<div class="row">
		<label><input type="checkbox" bind:checked={tab.regex} /> Regular expressions</label>
		<label><input type="checkbox" bind:checked={tab.block} /> Block</label>
		<label><input type="checkbox" bind:checked={tab.flag} /> Report</label>
	</div>
	<div class="row">
		<button class="btn" type="submit">Add rule</button>
		<button class="btn primary" type="button" disabled={tab.busy} onclick={() => tab.save()}>Save rules</button>
	</div>
</form>

<style>
	ul {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
	}
	.grow {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.row {
		display: flex;
		gap: 1rem;
		align-items: center;
	}
	.muted {
		color: var(--text-muted);
	}
</style>
