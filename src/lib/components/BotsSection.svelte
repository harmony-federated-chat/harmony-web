<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	/* Settings, Bots (desktop `view_automation.rs::bots_page`); the logic is in `logic/bots.ts`. */
	import { BOTS_INTRO, BotsFlow, initialBots } from '../logic/bots';
	import { useApp } from '../state/context';

	const app = useApp();
	const ui = $state(initialBots());
	const flow = new BotsFlow(app.backend, ui);
	$effect(() => {
		void flow.load();
	});
</script>

<h1>Bots</h1>
<p class="muted">{BOTS_INTRO}</p>

{#if ui.shown}
	<div class="card" role="status" data-testid="bot-secret-card">
		<strong>{ui.shown.title}</strong>
		<span class="warn">Copy this key now. It is shown only once and cannot be looked up again.</span>
		<code data-testid="bot-secret">{ui.shown.secret}</code>
		<div class="row">
			<button class="btn" onclick={() => void navigator.clipboard?.writeText(ui.shown!.secret)}>Copy key</button>
			<button class="btn" onclick={() => flow.hide()}>I have saved it</button>
		</div>
	</div>
{/if}

<form class="card" onsubmit={(e) => (e.preventDefault(), void flow.create())}>
	<strong>Make a bot</strong>
	<label>
		<span class="muted">Username (letters, digits and . _ % + -)</span>
		<input class="input" placeholder="robot" aria-label="Bot username" bind:value={ui.username} />
	</label>
	<label>
		<span class="muted">Display name (optional)</span>
		<input class="input" placeholder="Robot" aria-label="Bot display name" bind:value={ui.name} />
	</label>
	<div class="row"><button class="btn primary" type="submit" disabled={ui.busy}>{ui.busy ? 'Working...' : 'Make bot'}</button></div>
	<span class="muted">You confirm with your passkey in the browser.</span>
</form>
{#if ui.notice}<p class="warn" role="alert">{ui.notice}</p>{/if}

{#if ui.bots === null}
	<p class="muted">Loading...</p>
{:else if ui.bots.length === 0}
	<p class="muted">You have no bots yet.</p>
{:else}
	{#each ui.bots as bot (bot.id)}
		<div class="card" data-testid="bot-{bot.username}">
			<strong>{bot.name}</strong>
			<span class="muted">{bot.fid}</span>
			{#each bot.keys as key (key.id)}
				<div class="row between">
					<span>{key.name} ...{key.hint}</span>
					{#if ui.armed === `key:${key.id}`}
						<button class="btn danger" onclick={() => flow.deleteKey(bot.id, key.id)}>Really? Revoke</button>
					{:else}
						<button class="btn" aria-label="Revoke key {key.name}" onclick={() => flow.arm(`key:${key.id}`)}>Revoke</button>
					{/if}
				</div>
			{/each}
			<div class="row">
				<button class="btn" onclick={() => flow.addKey(bot.id)}>Add a key</button>
				{#if ui.armed === `bot:${bot.id}`}
					<button class="btn danger" onclick={() => flow.deleteBot(bot.id)}>Really? Delete bot</button>
				{:else}
					<button class="btn" onclick={() => flow.arm(`bot:${bot.id}`)}>Delete bot</button>
				{/if}
			</div>
		</div>
	{/each}
{/if}

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.75rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-lg);
		background: var(--bg-raised);
	}
	.muted {
		color: var(--text-muted);
	}
	.warn {
		color: var(--danger);
	}
	.row {
		display: flex;
		gap: 0.4rem;
		flex-wrap: wrap;
		align-items: center;
	}
	.between {
		justify-content: space-between;
	}
	code {
		word-break: break-all;
	}
</style>
