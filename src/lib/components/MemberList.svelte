<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import { groupMembers } from '../logic/members';
	import Avatar from './Avatar.svelte';
	import { presenceWord } from '../logic/status';

	/** The members of a community, or of a group conversation (which has no roles). */
	let { communityId, dmId }: { communityId?: string; dmId?: string } = $props();
	const app = useApp();

	const groups = $derived.by(() => {
		if (!communityId) {
			const users = (app.dm(dmId!)?.memberIds ?? []).flatMap((m) => app.users[m] ?? []);
			return [{ key: 'members', title: 'Members', users }];
		}
		const r = app.roster[communityId];
		return r ? groupMembers(r.roles, r.members, app.users, (id) => app.shownIn(communityId, id).name) : [];
	});
	const shown = (userId: string) => app.shownIn(communityId ?? dmId, userId);
	const roleColor = (userId: string) => {
		const r = communityId ? app.roster[communityId] : undefined;
		const member = r?.members.find((m) => m.userId === userId);
		const roles = (r?.roles ?? []).filter((x) => member?.roleIds.includes(x.id) && x.color);
		return roles.sort((a, b) => a.position - b.position)[0]?.color;
	};

	import StatusLine from './StatusLine.svelte';
</script>

<aside class="members" aria-label="Members">
	{#each groups as g (g.key)}
		<section>
			<h3>{g.title} <span>{g.users.length}</span></h3>
			<ul>
				{#each g.users as u (u.id)}
					<li>
						<button
							class:offline={u.presence === 'offline'}
							onclick={(e) => app.openProfile(u.id, communityId, dmId ?? undefined, e.currentTarget.getBoundingClientRect())}
							oncontextmenu={(e) => communityId && (e.preventDefault(), app.manage.openUserMenu(u.id, communityId, e.clientX, e.clientY))}
							aria-label="{shown(u.id).name}, {presenceWord(u.presence, u.id === app.me?.id)}{u.id === app.me?.id ? ', you' : ', open profile'}"
						>
							<Avatar id={shown(u.id).seed} name={shown(u.id).name} size={32} presence={u.presence} picture={shown(u.id).picture} />
							<span class="text">
								<span class="name" style:color={roleColor(u.id)}>{shown(u.id).name}</span>
								{#if (app.statusLineOf(u.id) ?? u.statusText) && u.presence !== 'offline'}
									<small><StatusLine userId={u.id} fallback={u.statusText} /></small>
								{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</aside>

<style>
	.members {
		width: 240px;
		height: 100%;
		overflow-y: auto;
		padding: 0.75rem 0.5rem;
		background: var(--bg-sidebar);
		border-left: 1px solid var(--border);
	}
	h3 {
		margin: 0.75rem 0.5rem 0.35rem;
		font-size: 0.72rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	h3 span {
		font-weight: 400;
		color: var(--text-faint);
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	button {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		padding: 0.3rem 0.5rem;
		border: 0;
		border-radius: var(--h-radius-md);
		background: none;
		text-align: left;
	}
	button:hover {
		background: var(--bg-hover);
	}
	button.offline {
		opacity: 0.55;
	}
	.text {
		display: grid;
		min-width: 0;
		line-height: 1.2;
	}
	.name,
	small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	small {
		color: var(--text-faint);
		font-size: 0.75rem;
	}
</style>
