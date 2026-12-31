<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// Moving the account in short steps; what each does is in `logic/move.ts`.
	import Dialog from './Dialog.svelte';
	import Icon from './Icon.svelte';
	import Steps from './Steps.svelte';
	import { MOVE_TEXTS, STILL_NO_ANSWER, broughtLines, isAddress, wrongAccount, type MoveFlow, type MoveUi } from '../logic/move';
	import { useApp } from '../state/context';

	const app = useApp();
	let { ui, flow }: { ui: MoveUi; flow: MoveFlow } = $props();

	const me = $derived(app.me?.handle ?? '');
	/** The step with the field to type in. */
	const asks = $derived(ui.step === 1);
	const last = $derived(ui.step === (ui.finish ? 2 : 3));
	/** The last step of a started move, with the link to the new server. */
	const link = $derived(last && !ui.finish && !ui.active ? ui.link : null);
	const heading = $derived.by(() => {
		if (asks) return ui.finish ? MOVE_TEXTS.oldQuestion : MOVE_TEXTS.newQuestion;
		if (ui.finish) return ui.active ? `You have moved: ${ui.input} now points here` : `Almost there: start the move from ${ui.input} too`;
		if (ui.step === 2) return `Move to ${ui.input}?`;
		return ui.active ? MOVE_TEXTS.moved : MOVE_TEXTS.confirmNew;
	});
	const label = $derived.by(() => {
		if (last) return 'Done';
		if (ui.busy && ui.finish) return 'Working…';
		// A wrong address is put right in the field; only a refusal is tried again.
		if (ui.error && (ui.finish ? isAddress(ui.input) : !asks)) return 'Try again';
		if (ui.finish) return 'Confirm the move';
		return asks ? 'Continue' : 'Continue in browser';
	});

	let copied = $state(false);
	$effect(() => {
		if (!ui.open) copied = false;
	});

	async function copy() {
		try {
			await navigator.clipboard.writeText(me);
			copied = true;
		} catch (e) {
			app.error = `Could not copy the address: ${e instanceof Error ? e.message : String(e)}`;
		}
	}

	const focusHere = (node: HTMLInputElement) => {
		// Filled in by a link: the button is next.
		if (!ui.linked) queueMicrotask(() => node.focus());
	};
	const focusLinked = (node: HTMLButtonElement) => {
		if (ui.linked && asks) queueMicrotask(() => node.focus());
	};
</script>

{#snippet written()}
	<ol>
		<li>Sign in as <b>{ui.input}</b></li>
		<li>Open Settings, Account, Finish a move</li>
		<li>
			Enter <b>{me}</b>
			<button class="btn" type="button" aria-label="Copy your old address" onclick={copy}>
				<Icon name="copy" />{copied ? 'Copied' : 'Copy'}
			</button>
		</li>
	</ol>
{/snippet}

<Dialog bind:open={() => ui.open, (open) => !open && flow.close()} title={ui.finish ? MOVE_TEXTS.finishTitle : MOVE_TEXTS.startTitle}>
	<!-- Enter goes on: from the field by itself, from the focused heading of a step without one. -->
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<form
		novalidate
		onsubmit={(e) => {
			e.preventDefault();
			void flow.next();
		}}
		onkeydown={(e) => {
			if (e.key === 'Enter' && e.target instanceof HTMLHeadingElement) e.currentTarget.requestSubmit();
		}}
	>
		<Steps step={ui.step} of={ui.finish ? 2 : 3} {heading} onback={!ui.finish && ui.step === 2 && !ui.busy ? () => flow.back() : undefined} focus={!asks}>
			{#if asks}
				<input
					class="input"
					type="email"
					autocapitalize="none"
					autocorrect="off"
					spellcheck="false"
					aria-label={ui.finish ? 'Old account' : 'New account'}
					placeholder={ui.finish ? 'you@old.example' : 'you@new.example'}
					value={ui.input}
					oninput={(e) => flow.input(e.currentTarget.value)}
					use:focusHere
				/>
				{#if !ui.finish}<span class="muted">{MOVE_TEXTS.newHint}</span>{/if}
				{#if wrongAccount(ui, me)}<p>You are signed in as {me}. Sign in as {ui.as} to finish the move.</p>{/if}
			{:else if ui.finish}
				{#if !ui.active}<p>Sign in as {ui.input}, open Settings, Account, Move my account.</p>{/if}
				{#if ui.brought}
					{#each broughtLines(ui.brought) as line (line)}<p>{line}</p>{/each}
					{#if ui.stillFailed}<p role="status">{STILL_NO_ANSWER}</p>{/if}
					{#if ui.brought.failed.length}
						<button class="btn" type="button" disabled={ui.busy} onclick={() => flow.retry()}>{ui.busy ? 'Working…' : 'Try again'}</button>
					{/if}
				{/if}
			{:else if ui.step === 2}
				<ul>
					<li><Icon name="users" /><span>{MOVE_TEXTS.willFind}</span></li>
					<li><Icon name="hash" /><span>{MOVE_TEXTS.willBring}</span></li>
					<li><Icon name="file" /><span>{MOVE_TEXTS.willGetFile}</span></li>
					<li><Icon name="chat" /><span>{MOVE_TEXTS.olderMessages}</span></li>
				</ul>
			{:else if ui.active}
				<p>People who look you up now find {ui.input}.</p>
			{:else}
				{#if link}
					<p>Nothing changes until you confirm there.</p>
					<a class="btn primary" href={link} target="_blank" rel="noopener noreferrer">Open {new URL(link).host}</a>
					<details>
						<summary>Do it yourself</summary>
						{@render written()}
					</details>
				{:else}
					{@render written()}
				{/if}
			{/if}
			{#if ui.busy && !ui.finish}<p class="muted" role="status">{MOVE_TEXTS.confirming}</p>{/if}
			{#if ui.error}<p class="error" role="alert">{ui.error}</p>{/if}
			<button class="btn" class:primary={!link} class:quiet={!!link} type="submit" disabled={!flow.ready} use:focusLinked>{label}</button>
		</Steps>
	</form>
</Dialog>

<style>
	form {
		overflow-wrap: anywhere;
	}
	p {
		margin: 0;
	}
	.quiet {
		background: transparent;
		border-color: transparent;
		color: var(--text-muted);
	}
	details ol {
		margin-top: 0.6rem;
	}
	.error {
		color: var(--danger);
	}
	ul,
	ol {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		margin: 0;
		text-align: left;
	}
	ul {
		padding: 0;
		list-style: none;
	}
	ul li {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	ul li :global(svg) {
		flex: none;
	}
	ol {
		padding-left: 1.4rem;
	}
	ol button {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		margin-left: 0.25rem;
	}
</style>
