<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import { groupMembers } from '../logic/members';
	import { dmPath } from '../logic/routes';
	import Avatar from './Avatar.svelte';

	let { communityId }: { communityId: string } = $props();
	const app = useApp();

	const groups = $derived.by(() => {
		const r = app.roster[communityId];
		return r ? groupMembers(r.roles, r.members, app.users) : [];
	});
	const roleColor = (userId: string) => {
		const r = app.roster[communityId];
		const member = r?.members.find((m) => m.userId === userId);
		const roles = (r?.roles ?? []).filter((x) => member?.roleIds.includes(x.id) && x.color);
		return roles.sort((a, b) => a.position - b.position)[0]?.color;
	};

	async function message(userId: string) {
		if (userId === app.me?.id) return;
		const dm = await app.backend.openDirectConversation([userId]);
		if (!app.dm(dm.id)) app.handleEvent({ type: 'conversation.created', conversation: dm });
		void goto(dmPath(dm.id));
	}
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
							onclick={() => message(u.id)}
							aria-label="{u.displayName}, {u.presence}{u.id === app.me?.id ? ', you' : ', send a message'}"
						>
							<Avatar id={u.id} name={u.displayName} size={32} presence={u.presence} picture={{ user: u.id }} />
							<span class="text">
								<span class="name" style:color={roleColor(u.id)}>{u.displayName}</span>
								{#if u.statusText && u.presence !== 'offline'}
									<small>{u.statusText}</small>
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
		border-radius: 8px;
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
