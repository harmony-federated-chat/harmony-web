<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { restoredText } from '../logic/backup';
	import type { BackupStatus, BackupWrapper } from '../backend/types';
	import Dialog from './Dialog.svelte';
	import { useApp } from '../state/context';

	/** Settings, Key backup (desktop Settings, Security): the backup's status, backing up now,
	 * adding a passkey or a recovery code, and the ways to open it. */
	const app = useApp();

	let status = $state<BackupStatus | null>(null);
	let wrappers = $state<BackupWrapper[]>([]);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	/** A new recovery code: shown once, until the user says it is saved. */
	let newCode = $state<string | null>(null);
	let restoreCode = $state('');
	let confirmDelete = $state(false);

	async function load() {
		const [s, w] = await Promise.all([app.backend.backupStatus(), app.backend.backupWrappers()]);
		status = s;
		wrappers = w;
	}

	$effect(() => {
		load().catch((e) => (error = message(e)));
	});

	const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

	async function run(action: () => Promise<string | void>) {
		busy = true;
		error = null;
		notice = null;
		try {
			notice = (await action()) ?? null;
			await load();
		} catch (e) {
			error = message(e);
		} finally {
			busy = false;
		}
	}

	const keys = (n: number) => (n === 1 ? '1 key' : `${n} keys`);
	const when = (ts: number) => new Date(ts).toLocaleDateString([], { dateStyle: 'medium' });

	const addPasskey = () =>
		run(async () => {
			await app.backend.addBackupPasskey();
			return 'Passkey added. It opens your key backup on a new device.';
		});
	const createCode = () =>
		run(async () => {
			newCode = await app.backend.createRecoveryCode();
		});
	const backUp = () => run(async () => `Backed up ${keys(await app.backend.backUpKeys())}.`);
	const remove = (w: BackupWrapper) => run(() => app.backend.removeBackupWrapper(w.id));
	const deleteBackup = () =>
		run(async () => {
			confirmDelete = false;
			await app.backend.deleteBackup();
			return 'The key backup is deleted.';
		});
	const restorePasskey = () => run(async () => restoredText(await app.backend.restoreWithPasskey()));
	const restoreRecovery = () =>
		run(async () => {
			const done = await app.backend.restoreWithRecoveryCode(restoreCode.trim());
			restoreCode = '';
			return restoredText(done);
		});
</script>

<h1>Key backup</h1>
<p class="muted">
	Your messages are end-to-end encrypted. Your devices share the keys with each other, so a new device reads your
	history without any step from you.
</p>

{#if !status}
	<p class="muted">{error ?? 'Loading…'}</p>
{:else}
	<div class="card status">
		<strong>
			{#if status.hasRecoveryCode}
				A recovery code exists.
			{:else if status.exists}
				A key backup exists on the server.
			{:else}
				No backup on the server. Your other devices are your backup.
			{/if}
		</strong>
		<span class="muted">
			A passkey or a recovery code lets you get your messages back if you lose every device. Both are optional.
		</span>
	</div>

	{#if newCode}
		<div class="card code" role="status">
			<strong>Your recovery code</strong>
			<code data-testid="recovery-code">{newCode}</code>
			<span class="muted">Write it down and keep it safe. It is shown only now.</span>
			<div><button class="btn primary" onclick={() => (newCode = null)}>I saved it</button></div>
		</div>
	{/if}

	{#if status.exists && !status.holdsKey}
		<h2>Restore from the backup</h2>
		<p class="muted">
			This device does not have the backup's key yet. Open the backup to read old messages and to add to it.
		</p>
		{#if status.hasPasskey}
			<div><button class="btn primary" disabled={busy} onclick={restorePasskey}>Restore with a passkey</button></div>
		{/if}
		<form
			class="row"
			onsubmit={(e) => {
				e.preventDefault();
				void restoreRecovery();
			}}
		>
			<input class="input" aria-label="Recovery code" autocomplete="off" bind:value={restoreCode} />
			<button class="btn primary" disabled={busy || !restoreCode.trim()}>Restore</button>
		</form>
	{:else}
		<div class="row">
			<button class="btn primary" disabled={busy} onclick={addPasskey}>Add a passkey</button>
			<button class="btn" disabled={busy} onclick={createCode}>
				{status.hasRecoveryCode ? 'Make a new recovery code' : 'Create a recovery code'}
			</button>
			{#if status.exists}
				<button class="btn" disabled={busy} onclick={backUp}>Back up now</button>
			{/if}
		</div>
	{/if}

	{#if status.exists}
		<div>
			<button class="btn danger" disabled={busy} onclick={() => (confirmDelete = true)}>Delete the key backup</button>
		</div>
	{/if}

	{#if notice}<p class="notice" role="status">{notice}</p>{/if}
	{#if error}<p class="error" role="alert">{error}</p>{/if}

	{#if wrappers.length}
		<h2>Ways to open the backup</h2>
		<ul class="wrappers">
			{#each wrappers as w (w.id)}
				<li class="card">
					<div>
						<strong>{w.kind === 'passkey' ? 'Passkey' : 'Recovery code'}</strong>
						<div class="muted">
							{w.rpId ? `${w.rpId} · ` : ''}added {when(w.createdAt)}
						</div>
					</div>
					<button class="btn danger" disabled={busy} onclick={() => remove(w)}>Remove</button>
				</li>
			{/each}
		</ul>
		{#if status.exists}<p class="muted">The backup holds {keys(status.records)}.</p>{/if}
	{/if}
{/if}

<Dialog bind:open={confirmDelete} title="Delete the key backup?">
	<p class="muted">
		Devices you add later will not get your old messages, and a recovery code stops working. You may be asked to
		sign in again.
	</p>
	<div class="row">
		<button class="btn danger" disabled={busy} onclick={deleteBackup}>Delete the key backup</button>
		<button class="btn" onclick={() => (confirmDelete = false)}>Cancel</button>
	</div>
</Dialog>

<style>
	h1 {
		margin-top: 0;
		font-size: 1.5rem;
	}
	h2 {
		margin: 1.5rem 0 0.5rem;
		font-size: 1.05rem;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-lg);
		background: var(--bg-raised);
	}
	.status,
	.code {
		flex-direction: column;
		align-items: flex-start;
		gap: 0.3rem;
		margin-bottom: 1rem;
	}
	code {
		font-size: 1.1rem;
		letter-spacing: 0.05em;
		user-select: all;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.wrappers {
		display: grid;
		gap: 0.75rem;
		margin: 0.5rem 0;
		padding: 0;
		list-style: none;
	}
	.notice {
		color: var(--success, var(--text));
	}
	.error {
		color: var(--danger);
	}
</style>
