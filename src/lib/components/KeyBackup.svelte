<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { restoredText } from '../logic/backup';
	import { oldBackupText } from '../logic/newway';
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
	/** What opens the replaced backups. */
	let oldWrappers = $state<BackupWrapper[]>([]);
	/** A replaced backup this device has not read all of. */
	const unread = $derived(status?.old.some((o) => o.read !== 'read') ?? false);

	async function load() {
		const [s, w] = await Promise.all([app.backend.backupStatus(), app.backend.backupWrappers()]);
		status = s;
		wrappers = w;
		oldWrappers = s.old.length ? await app.backend.oldBackupWrappers() : [];
	}

	$effect(() => {
		// Again when the backup changed here or through another device.
		void app.devices.backup;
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

	const newKey = () => run(async () => app.devices.replaceKey());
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
			{#if status.needsNewWay}
				Your backup needs a new recovery code or passkey.
			{:else if status.hasRecoveryCode}
				A recovery code exists.
			{:else if status.exists}
				A key backup exists on the server.
			{:else if status.old.length}
				Only an older backup is on the server.
			{:else}
				No backup on the server. Your other devices are your backup.
			{/if}
		</strong>
		<span class="muted">
			A passkey or a recovery code lets you get your messages back if you lose every device. Both are optional.
		</span>
	</div>

	{#if status.waitsForKey}
		<div class="card warning">
			<p>
				The new key for your backup has not arrived on this device yet. Open Harmony on another of your devices. If
				you have none left, make a new one.
			</p>
			<button class="btn" disabled={busy} onclick={newKey}>Make a new backup key</button>
		</div>
	{:else if app.devices.atRisk}
		<div class="card warning">
			<p>Your backup may still be open to the lost device.</p>
			<button class="btn" disabled={busy} onclick={newKey}>Make a new backup key</button>
		</div>
	{/if}
	{#if status.foreign}
		<div class="card warning">
			<p>
				The backup on the server is not the right one for your account, so nothing is saved to it. Delete it, then
				make a new recovery code or passkey.
			</p>
			<button class="btn danger" disabled={busy} onclick={() => (confirmDelete = true)}>Delete the key backup</button>
		</div>
	{/if}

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
			<button class="btn primary" disabled={busy || status.waitsForKey} onclick={addPasskey}>Add a passkey</button>
			<button class="btn" disabled={busy || status.waitsForKey} onclick={createCode}>
				{status.hasRecoveryCode ? 'Make a new recovery code' : 'Create a recovery code'}
			</button>
			{#if status.exists}
				<button class="btn" disabled={busy} onclick={backUp}>Back up now</button>
			{/if}
		</div>
	{/if}

	{#if status.exists || status.old.length}
		<div class="delete">
			<button class="btn danger" disabled={busy} onclick={() => (confirmDelete = true)}>Delete the key backup</button>
		</div>
	{/if}

	{#if notice}<p class="notice" role="status">{notice}</p>{/if}
	{#if error}<p class="error" role="alert">{error}</p>{/if}

	{#if status.old.length}
		<h2>Older backups</h2>
		<ul class="wrappers">
			{#each status.old as o (o.id)}
				<li class="card old">
					{#each oldBackupText(o) as line (line)}
						<p>{line}</p>
					{/each}
				</li>
			{/each}
		</ul>
		{#if oldWrappers.length}
			<p class="muted">
				Opened by: {oldWrappers
					.map((w) => `${w.kind === 'passkey' ? 'a passkey' : 'a recovery code'} added ${when(w.createdAt)}`)
					.join(', ')}.
			</p>
		{/if}
		{#if unread && !(status.exists && !status.holdsKey)}
			<div class="stack">
			{#if status.old.some((o) => o.hasPasskey)}
				<div><button class="btn" disabled={busy} onclick={restorePasskey}>Open with your old passkey</button></div>
			{/if}
			{#if status.old.some((o) => o.hasRecoveryCode)}
				<form
					class="row old-code"
					onsubmit={(e) => {
						e.preventDefault();
						void restoreRecovery();
					}}
				>
					<label>
						Old recovery code
						<input class="input" autocomplete="off" bind:value={restoreCode} />
					</label>
					<button class="btn" disabled={busy || !restoreCode.trim()}>Open with your old code</button>
				</form>
			{/if}
			</div>
		{/if}
	{/if}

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
	{#if status?.old.length}
		<p class="muted">Your older backups are deleted too, with any messages that are only in them.</p>
	{/if}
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
	.warning {
		flex-wrap: wrap;
		margin-bottom: 1rem;
		border-color: var(--danger);
	}
	.warning p,
	.old p {
		margin: 0;
	}
	.status,
	.code,
	.old {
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
	.stack {
		display: grid;
		gap: 1rem;
	}
	.delete {
		margin-top: 0.75rem;
	}
	.old-code {
		align-items: flex-end;
	}
	.old-code label {
		display: grid;
		flex: 1 1 18rem;
		gap: 0.25rem;
		font-size: 0.9rem;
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
