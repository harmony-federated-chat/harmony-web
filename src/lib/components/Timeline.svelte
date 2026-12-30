<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import { LongPress } from '../logic/long-press';
	import { roving } from '../roving';
	import { useApp } from '../state/context';
	import { groupTimeline, participantText } from '../logic/grouping';
	import { callRecordText } from '../logic/voice';
	import Avatar from './Avatar.svelte';
	import BlockedLine from './BlockedLine.svelte';
	import Icon from './Icon.svelte';
	import MessageItem from './MessageItem.svelte';
	import RequestTexts from './RequestTexts.svelte';
	import { split } from '../logic/receipts.svelte';
	import { AT_END, afterChange, anchorOf, lastTopAfter, onNewLast, pinnedAfterScroll, type Anchor } from '../logic/scroll';
	import { formatAgo } from '../logic/text';
	import type { Message } from '../backend/types';
	import { languages } from '../logic/time';

	let { conversationId, title }: { conversationId: string; title: string } = $props();
	const app = useApp();

	const conv = $derived(app.conversation(conversationId));
	/** Ended calls of a DM (harmony-voice §3.4) and who came to a group DM or left it (harmony-chat
	 * §4.3.9), as lines between the messages. */
	const callLines = $derived(
		!!app.communityOf(conversationId)
			? []
			: [
					...app.voice.recordsIn(conversationId).map((c) => ({ id: c.id, timestamp: c.started_at, text: callRecordText(c, app.me?.id ?? '', (f) => app.nameAt(conversationId, f)) })),
					...(app.participantChanges[conversationId] ?? []).map((c, i) => ({
						id: `people:${i}:${c.at}`,
						timestamp: c.at,
						text: participantText(c, app.me?.id ?? '', (f) => app.nameAt(conversationId, f)),
						people: true
					}))
				]
	);
	/** Messages of a blocked person asked for with "Show", until the conversation is left. */
	let revealed = $state<string[]>([]);
	$effect.pre(() => {
		void conversationId;
		revealed = [];
		// A new view: invite previews that failed may be asked for again.
		untrack(() => app.invites.newView());
	});
	const hidden = (m: Message) => app.isHidden(m) && !revealed.includes(m.id);
	const show = (messages: Message[]) => (revealed = [...revealed, ...messages.map((m) => m.id)]);
	const items = $derived(groupTimeline(conv.messages, undefined, callLines, hidden));
	$effect(() => {
		const id = conversationId;
		if (!app.communityOf(id) && app.voice.supported) void app.voice.loadRecords(id);
	});
	$effect(() => {
		const id = conversationId;
		if (!app.communityOf(id)) {
			void app.loadParticipantChanges(id);
			untrack(() => void app.loadRequestTexts(id));
		}
	});
	/** Who stopped reading under which message (desktop `receipts.rs`, `view_receipts.rs`). */
	const under = $derived(app.prefs.receipts.under(conversationId, conv.messages, app.me?.id ?? ''));
	const inCommunity = $derived(!!app.communityOf(conversationId));
	const byId = $derived(new Map(conv.messages.map((m) => [m.id, m])));

	let scroller: HTMLDivElement | undefined = $state();
	let content: HTMLDivElement | undefined = $state();
	/** The reader is at the newest message, and stays there. */
	let pinned = true;
	/** Where the view was when last heard of, and what was then read. */
	let lastTop = 0;
	let anchor: Anchor | null = null;
	let shownConversation: string | undefined;
	let firstId: string | undefined;
	let lastId: string | undefined;
	let lastAt = 0;
	/** The message a jump went to, by element id: it is what stays put until the user moves. */
	let target: string | null = null;
	let newBelow = $state(false);
	/** The last move of the view was the user's, not one made here. */
	let byUser = false;

	// A finger held on a message opens its actions. One pair of listeners for the whole list.
	const press = new LongPress();
	/** What a finger held on keeps for itself: links have the browser's menu, buttons their own. */
	const OWN = 'a, button, input, textarea, select, video, audio, summary';
	/** Whether a finger held on `target` is for the message. A picture opens on a tap, no more. */
	const holds = (target: Element) => !!target.closest('.msg') && (!!target.closest('.thumb') || !target.closest(OWN));

	function pointerdown(e: PointerEvent) {
		userMoves();
		notePointer(e);
		const target = e.target as Element;
		const msg = target.closest('.msg');
		// An existing selection is being worked on.
		if (!msg || !holds(target) || getSelection()?.isCollapsed === false) return press.cancel();
		press.down(e, () => msg.querySelector<HTMLElement>('[data-sheet]')?.click());
	}

	function pointermove(e: PointerEvent) {
		notePointer(e);
		press.move(e);
	}

	/** Which kind of pointer it was last, for what hovering shows (a touch screen may have a mouse). */
	function notePointer(e: PointerEvent) {
		(e.currentTarget as HTMLElement).toggleAttribute('data-touch', e.pointerType !== 'mouse');
	}

	function keydown(e: KeyboardEvent) {
		(e.currentTarget as HTMLElement).removeAttribute('data-touch');
		userMoves();
	}

	/** The browser's own menu would open over the sheet. */
	function contextmenu(e: Event) {
		const target = e.target as Element;
		if ((e.currentTarget as HTMLElement).hasAttribute('data-touch') && holds(target)) e.preventDefault();
	}
	onDestroy(() => press.cancel());

	const dayLabel = (ts: number) => {
		const d = new Date(ts);
		const today = new Date();
		const yesterday = new Date(Date.now() - 86_400_000);
		if (d.toDateString() === today.toDateString()) return 'Today';
		if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
		return d.toLocaleDateString(languages(), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
	};

	function onscroll() {
		if (!scroller) return;
		const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
		const top = scroller.scrollTop;
		const kept = lastTopAfter(pinned, { top, lastTop });
		pinned = pinnedAfterScroll(pinned, { top, lastTop, distance });
		remember();
		lastTop = kept;
		if (distance < AT_END) {
			newBelow = false;
			// What was missed during a break counts as read once the user has scrolled to the end.
			if (byUser && app.isWatched(conversationId) && !conv.hasNewer) app.markConversationRead(conversationId);
		}
		if (scroller.scrollTop < 160 && conv.hasMore && !conv.loading) void app.loadOlder(conversationId);
	}

	/** Wheel, touch, pointer or key: what scrolls from here on is the user. At the end already,
	 * nothing scrolls, so it counts at once. */
	function userMoves() {
		byUser = true;
		target = null;
		onscroll();
	}

	function toBottom(asked = false) {
		byUser = asked;
		if (!scroller) return;
		target = null;
		pinned = true;
		scroller.scrollTop = scroller.scrollHeight;
		remember();
		newBelow = false;
	}

	/** The messages in the list, by id, with where they are on the screen. */
	function* placed() {
		for (const el of content!.querySelectorAll<HTMLElement>('[id^="msg-"]')) {
			const { top, bottom } = el.getBoundingClientRect();
			yield { id: el.id, top, bottom };
		}
	}

	function remember() {
		if (!scroller || !content) return;
		lastTop = scroller.scrollTop;
		const viewTop = scroller.getBoundingClientRect().top;
		const wanted = target ? document.getElementById(target) : null;
		if (pinned) anchor = null;
		else if (wanted && scroller.contains(wanted)) anchor = { id: wanted.id, offset: wanted.getBoundingClientRect().top - viewTop };
		else anchor = anchorOf(placed(), viewTop);
	}

	/** The list or the view on it changed size. */
	function settle() {
		if (!scroller) return;
		const el = anchor && document.getElementById(anchor.id);
		const offset = el && scroller.contains(el) ? el.getBoundingClientRect().top - scroller.getBoundingClientRect().top : null;
		const change = afterChange(pinned, anchor, offset);
		if (change && 'to' in change) scroller.scrollTop = scroller.scrollHeight;
		else if (change) scroller.scrollTop += change.by;
		remember();
	}

	// Pictures, reactions, a notice under a message, the text field, the window.
	$effect(() => {
		if (!scroller || !content) return;
		const sizes = new ResizeObserver(settle);
		sizes.observe(scroller);
		sizes.observe(content);
		return () => sizes.disconnect();
	});

	// Keep the scroll position sensible when messages change.
	$effect(() => {
		const id = conversationId;
		const msgs = conv.messages;
		const el = scroller;
		if (!el) return;
		const first = msgs[0]?.id;
		const last = msgs.at(-1)?.id;
		const at = msgs.at(-1)?.createdAt ?? 0;
		const quiet = !!msgs.at(-1) && app.isHidden(msgs.at(-1)!);
		const lastMine = msgs.at(-1)?.authorId === app.me?.id;
		void tick().then(() => {
			if (id !== shownConversation) {
				firstId = lastId = undefined;
				lastAt = 0;
				newBelow = false;
			}
			if (firstId === undefined && last) {
				shownConversation = id;
				toBottom(); // first render of this conversation
			} else {
				const then = last && lastId && last !== lastId ? onNewLast(pinned, { id: lastId, at: lastAt }, { id: last, at, mine: lastMine }) : null;
				if (then === 'end') toBottom();
				else {
					if (then === 'new' && first === firstId && !quiet) newBelow = true;
					settle(); // an older page above, or a message below the view
				}
			}
			firstId = first;
			lastId = last;
			lastAt = at;
			// A short first page may not fill the viewport; fetch more.
			if (el.scrollHeight <= el.clientHeight && conv.hasMore && !conv.loading) void app.loadOlder(conversationId);
		});
	});

	/** Scrolls to a message and flashes it; one that is not loaded is loaded with the page around it. */
	export async function jump(id: string) {
		if (!(await app.jumpTo(conversationId, id))) return;
		await tick();
		const el = document.getElementById('msg-' + id);
		if (!el) return;
		byUser = false;
		// Going to a message further up is leaving the end; one near it may move nothing.
		const box = el.getBoundingClientRect();
		const view = scroller!.getBoundingClientRect();
		pinned = scroller!.scrollTop + box.top - view.top - (view.height - box.height) / 2 >= scroller!.scrollHeight - scroller!.clientHeight - 1;
		// At once: a smooth scroll is ended by the first thing that is added above on the way.
		el.scrollIntoView({ block: 'center', behavior: 'instant' });
		target = el.id;
		remember();
		el.classList.remove('flash');
		void el.offsetWidth;
		el.classList.add('flash');
	}

	// A message the search found: gone to once the conversation is shown here.
	$effect(() => {
		const want = app.nav.jumping;
		if (!want || want.conversationId !== conversationId || !conv.loaded) return;
		app.nav.jumping = null;
		void tick().then(() => jump(want.messageId));
	});

	/** Arrow keys past what is loaded load more. */
	function past(end: 'start' | 'end') {
		if (end === 'start' && conv.hasMore && !conv.loading) void app.loadOlder(conversationId);
		else if (end === 'end' && conv.hasNewer) void toLatest();
	}

	async function toLatest() {
		await app.loadLatest(conversationId);
		await tick();
		toBottom();
	}
</script>

{#snippet readersOf(id: string)}
	{@const readers = under.get(id)}
	{#if readers?.length}
		{@const [shown, more] = split(readers, inCommunity)}
		<button
			class="readers"
			aria-label="Read by {readers.map((r) => app.nameAt(conversationId, r.user)).join(', ')}"
			title={readers.slice(0, 12).map((r) => `${app.nameAt(conversationId, r.user)} ${r.at ? 'read ' + formatAgo(app.prefs.now, r.at) : 'read'}`).join('\n')}
			onclick={() => (app.prefs.readers = { conversationId, messageId: id })}
		>
			<!-- The two ticks say what the pictures are: who has read this far. -->
			<Icon name="checks" size={14} />
			{#each shown as r (r.user)}
				{@const who = app.shownAt(conversationId, r.user)}
				<Avatar id={who.seed} name={who.name} size={16} picture={who.picture} />
			{/each}
			{#if more > 0}<span class="more">+{more}</span>{/if}
		</button>
	{/if}
{/snippet}

<div class="timeline">
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div class="scroller" bind:this={scroller} use:roving={{ past }} onscroll={() => (press.cancel(), onscroll())} onwheel={userMoves} ontouchmove={userMoves} onpointerdown={pointerdown} onpointermove={pointermove} onpointerup={() => press.cancel()} onpointercancel={() => press.cancel()} oncontextmenu={contextmenu} onkeydown={keydown} role="log" aria-label="Messages in {title}" aria-live="polite">
		<div bind:this={content}>
			{#if conv.hasMore}
				<div class="older">
					<button class="btn" disabled={conv.loading} onclick={() => app.loadOlder(conversationId)}>
						{conv.loading ? 'Loading…' : 'Load older messages'}
					</button>
				</div>
			{:else if conv.loaded}
				<div class="start">
					<h2>This is the beginning of {title}</h2>
					<p>Say something to get things going.</p>
				</div>
			{/if}

			<RequestTexts {conversationId} />

			{#each items as item (item.key)}
				{#if item.kind === 'day'}
					<div class="day" role="separator"><span>{dayLabel(item.timestamp)}</span></div>
				{:else if item.kind === 'call'}
					<div class="callline" role="status"><Icon name={item.people ? 'users' : 'phone'} size={14} /> {item.text}</div>
				{:else if item.kind === 'blocked'}
					<div class="group">
						{#each item.messages as m (m.id)}<span id="msg-{m.id}"></span>{/each}
						<BlockedLine count={item.messages.length} shows="msg-{item.messages[0].id}" onshow={() => show(item.messages)} />
						{#each item.messages as m (m.id)}{@render readersOf(m.id)}{/each}
					</div>
				{:else}
					<div class="group">
						{#each item.messages as m, i (m.id)}
							{@const replied = m.replyTo ? byId.get(m.replyTo) : undefined}
							<MessageItem
								message={m}
								compact={i > 0}
								{replied}
								onshowreplied={replied && hidden(replied) ? () => show([replied]) : undefined}
								onjump={jump}
							/>
							{@render readersOf(m.id)}
						{/each}
					</div>
				{/if}
			{/each}

			{#if conv.hasNewer}
				<div class="older">
					<button class="btn" onclick={toLatest}>Jump to the latest messages</button>
				</div>
			{/if}

			{#if !conv.loaded && conv.loading}
				<p class="loading">Harmonizing...</p>
			{/if}
		</div>
	</div>

	{#if newBelow}
		<button class="jump btn primary" onclick={() => toBottom(true)}><Icon name="down" size={14} /> New messages</button>
	{/if}
</div>

<style>
	.timeline {
		position: relative;
		flex: 1;
		min-height: 0;
	}
	.scroller {
		height: 100%;
		overflow-y: auto;
		padding: 1rem 0 0.5rem;
		overflow-anchor: none;
	}
	.group {
		margin-top: 0.9rem;
	}
	.readers {
		display: flex;
		align-items: center;
		gap: 3px;
		/* Under the text of the message, as in the desktop app: past the picture and its gap. */
		margin: 2px 1rem 0 calc(1rem + 40px + 0.75rem);
		padding: 2px 0;
		border: 0;
		background: transparent;
		color: var(--text-faint);
		font-size: 0.75rem;
	}
	.callline {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 4px 16px;
		font-size: 0.85em;
		opacity: 0.75;
	}
	.day {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 1.2rem 1rem 0.2rem;
		color: var(--text-faint);
		font-size: 0.75rem;
		font-weight: 600;
	}
	.day::before,
	.day::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--border);
	}
	.older,
	.start {
		padding: 0.5rem 1rem 1rem;
		text-align: center;
	}
	.start h2 {
		margin: 1rem 0 0.25rem;
		font-size: 1.3rem;
	}
	.start p,
	.loading {
		margin: 0;
		color: var(--text-muted);
		text-align: center;
	}
	.jump {
		position: absolute;
		left: 50%;
		bottom: 0.75rem;
		transform: translateX(-50%);
		box-shadow: var(--shadow);
	}
</style>
