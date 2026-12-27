<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// The own profile as others see it, and whether it is right (harmony-chat §2.11.7). Nothing is
	// confirmed without the press.
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import { wholeSeen } from '../logic/own-profile';
	import Avatar from './Avatar.svelte';
	import Dialog from './Dialog.svelte';

	const app = useApp();
	const own = $derived(app.own.profile);
	const ref = (id: string | undefined) => (id && app.meId ? { user: app.meId, image: id } : undefined);
	const avatar = $derived(ref(own?.fields.avatar));
	const banner = $derived(ref(own?.fields.banner));
	const avatarUrl = $derived(app.own.asking && avatar ? app.pictureUrl(avatar) : undefined);
	const bannerUrl = $derived(app.own.asking && banner ? app.pictureUrl(banner) : undefined);
	/** A picture that is asked about and not on the screen: it cannot be said to be right. */
	const unseen = $derived((!!own?.toConfirm?.avatar && !avatarUrl) || (!!own?.toConfirm?.banner && !bannerUrl));
	const failed = $derived((!!avatar && app.pictureFailed(avatar)) || (!!banner && app.pictureFailed(banner)));

	// All of the profile is on the screen, also what is not asked about: without knowing that, the
	// client could not sign it after the answer, and would ask again.
	$effect(() => {
		if (app.own.asking && own && !own.invalid) app.own.shown(wholeSeen(own.fields, avatarUrl, bannerUrl));
	});

	async function change() {
		app.own.asking = false;
		app.profileOpen = null;
		await goto('/settings');
	}
</script>

<Dialog bind:open={app.own.asking} title="Is this still your profile?">
	{#if own && app.me}
		<div class="preview" data-testid="confirm-profile">
			{#if bannerUrl}
				<img class="banner" src={bannerUrl} alt="Banner" />
			{:else}
				<div class="banner none">{banner ? '' : 'No banner'}</div>
			{/if}
			<div class="who">
				<Avatar id={app.me.id} name={own.displayName} size={64} picture={avatar} />
				<div>
					<strong>{own.toConfirm?.name === '' ? 'No name chosen' : own.displayName}</strong>
					<div class="muted">{app.me.handle}</div>
					{#if !avatar}<div class="muted">No picture</div>{/if}
				</div>
			</div>
			<p class="bio" class:muted={!own.fields.bio}>{own.fields.bio || 'No bio'}</p>
		</div>
		{#if failed}<p class="error" role="alert">A picture could not be loaded.</p>{/if}
		{#if app.own.error}<p class="error" role="alert">{app.own.error}</p>{/if}
		<div class="buttons">
			<button class="btn primary" disabled={app.own.busy || app.own.settling || unseen} onclick={() => app.own.confirm()}>Yes, keep it</button>
			<button class="btn" onclick={change}>Change it</button>
		</div>
	{/if}
</Dialog>

<style>
	.preview {
		overflow: hidden;
		overflow-wrap: anywhere;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
	}
	.banner {
		display: block;
		width: 100%;
		height: 96px;
		object-fit: cover;
	}
	.banner.none {
		display: grid;
		place-items: center;
		height: 48px;
		background: var(--bg-input);
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		padding: 0.7rem 0.8rem 0;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.bio {
		margin: 0;
		padding: 0.7rem 0.8rem;
		white-space: pre-wrap;
	}
	.error {
		color: var(--danger);
		font-size: 0.85rem;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 1rem;
	}
	.buttons .btn {
		flex: 1;
	}
	@media (max-width: 760px) {
		.buttons .btn {
			min-height: 2.75rem;
		}
	}
</style>
