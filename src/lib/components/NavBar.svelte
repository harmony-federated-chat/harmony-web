<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';

	/** Back and forward through the places visited (the browser's history) and the search. */
	const app = useApp();

	/** A phone has a screen of its own for it, not the quick search. */
	function search() {
		if (matchMedia('(max-width: 760px)').matches) {
			app.navOpen = false;
			app.phoneView = 'search';
		} else app.nav.searchOpen = true;
	}
</script>

<div class="navbar">
	<button class="icon-btn" aria-label="Back" title="Back (Alt+Left)" disabled={!app.nav.canBack} onclick={() => app.nav.back()}>
		<Icon name="left" size={16} />
	</button>
	<button class="icon-btn" aria-label="Forward" title="Forward (Alt+Right)" disabled={!app.nav.canForward} onclick={() => app.nav.forward()}>
		<Icon name="right" size={16} />
	</button>
	<button class="search" aria-label="Search" title="Search messages and channels (Ctrl+K)" onclick={search}>
		<Icon name="search" size={14} />
		<span>Search</span>
		<kbd>Ctrl K</kbd>
	</button>
</div>

<style>
	.navbar {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.4rem 0.5rem;
		border-bottom: 1px solid var(--border);
		flex: none;
	}
	.icon-btn:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.search {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		padding: 0.3rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-sm);
		background: var(--bg-input);
		color: var(--text-muted);
		font: inherit;
		font-size: 0.8rem;
		cursor: pointer;
	}
	.search span {
		flex: 1;
		text-align: left;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	kbd {
		font: inherit;
		font-size: 0.68rem;
		color: var(--text-faint);
	}
	@media (max-width: 760px) {
		.navbar .icon-btn,
		kbd {
			display: none;
		}
		.search {
			min-height: 44px;
		}
	}
</style>
