<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { useApp } from '../state/context';
	import { ACTIVITY_KINDS, EXPIRIES, MAX_TEXT, charsLeft, noStatus } from '../logic/status';
	import { StatusDialogFlow, initialStatusDialog } from '../logic/status-dialog';
	import { page } from '$app/state';
	import { parseToken } from '../logic/expressions';
	import Dialog from './Dialog.svelte';
	import EmojiPicker from './EmojiPicker.svelte';

	/** "Set status" (desktop `view_status.rs`): custom status with emoji and expiry, and an activity. */
	const app = useApp();
	const ui = $state(initialStatusDialog());
	let picking = $state(false);
	const flow = new StatusDialogFlow(
		ui,
		(s) => app.saveStatus(s),
		() => Date.now(),
		() => -new Date().getTimezoneOffset()
	);

	/** The picked emoji: a Unicode emoji, or a custom one of the open community (`<:name:id>`). */
	function pickEmoji(emoji: string) {
		const t = parseToken(emoji);
		const community = page.params.community;
		ui.form.emoji = t && community ? { custom: { communityId: community, id: t.id, name: t.name } } : { unicode: emoji };
		picking = false;
	}

	// Opening is only a reaction to `app.statusOpen`; closing (Save, Cancel, Escape) clears it.
	$effect(() => {
		if (app.statusOpen) untrack(() => !ui.open && flow.open(app.statuses[app.meId ?? ''] ?? noStatus()));
	});
	$effect(() => {
		if (!ui.open) app.statusOpen = false;
	});
	const emojiText = $derived(ui.form.emoji ? ('unicode' in ui.form.emoji ? ui.form.emoji.unicode : `:${ui.form.emoji.custom.name}:`) : '');
</script>

<Dialog pop bind:open={ui.open} title="Set status">
	<form
		onsubmit={(e) => {
			e.preventDefault();
			void flow.save();
		}}
	>
		<div class="row">
			<button type="button" class="btn emoji" data-picker-toggle aria-label="Choose an emoji" onclick={() => (picking = !picking)}>{emojiText || '🙂'}</button>
			<input class="input" placeholder="What's your status?" aria-label="Status text" bind:value={ui.form.text} />
		</div>
		{#if picking}
			<EmojiPicker communityId={page.params.community} label="Status emoji" onpick={pickEmoji} onclose={() => (picking = false)} />
		{/if}
		{#if ui.form.emoji}
			<button type="button" class="link" onclick={() => (ui.form.emoji = null)}>Remove the emoji</button>
		{/if}
		<small class:over={charsLeft(ui.form) < 0}>{charsLeft(ui.form)} of {MAX_TEXT} characters left</small>

		<h3>Clear after</h3>
		<div class="chips">
			{#each EXPIRIES as x}
				<label class="chip" class:on={ui.form.expiry === x.id}>
					<input type="radio" name="expiry" value={x.id} bind:group={ui.form.expiry} />{x.label}
				</label>
			{/each}
		</div>

		<h3>Activity</h3>
		<div class="chips">
			<label class="chip" class:on={ui.form.kind === null}>
				<input type="radio" name="kind" checked={ui.form.kind === null} onchange={() => (ui.form.kind = null)} />None
			</label>
			{#each ACTIVITY_KINDS as k}
				<label class="chip" class:on={ui.form.kind === k.id}>
					<input type="radio" name="kind" checked={ui.form.kind === k.id} onchange={() => (ui.form.kind = k.id)} />{k.label}
				</label>
			{/each}
		</div>
		{#if ui.form.kind}
			<input class="input" placeholder="What are you doing?" aria-label="Activity text" bind:value={ui.form.activityText} />
		{/if}
		<p class="note">Your status and activity are not encrypted: the server and everyone who sees your presence can read them.</p>
		{#if ui.error}<p class="error" role="alert">{ui.error}</p>{/if}
		<div class="actions">
			<button type="button" class="btn" disabled={ui.busy} onclick={() => flow.clear()}>Clear status</button>
			<span class="spacer"></span>
			<button type="button" class="btn" onclick={() => (ui.open = false)}>Cancel</button>
			<button type="submit" class="btn primary" disabled={ui.busy}>{ui.busy ? 'Saving…' : 'Save'}</button>
		</div>
	</form>
</Dialog>

<style>
	form {
		display: grid;
		gap: 0.6rem;
	}
	.row {
		display: flex;
		gap: 0.5rem;
	}
	.row .input {
		flex: 1;
	}
	.emoji {
		font-size: 1.2rem;
	}
	h3 {
		margin: 0.4rem 0 0;
		font-size: 0.9rem;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.chip {
		padding: 0.25rem 0.65rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-full);
		font-size: 0.85rem;
		cursor: pointer;
	}
	.chip.on {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.chip input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	small,
	.note {
		margin: 0;
		color: var(--text-faint);
		font-size: 0.78rem;
	}
	.over,
	.error {
		color: var(--danger);
	}
	.link {
		justify-self: start;
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font-size: 0.82rem;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
	}
	.spacer {
		flex: 1;
	}
</style>
