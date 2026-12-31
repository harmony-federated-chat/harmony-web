<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script module lang="ts">
	import { takeTexts } from '../logic/rescue';
	import { fieldSource, unsentSource } from '../logic/unsent';

	// What was written and chosen but not sent survives switching conversations, and goes with
	// its conversation from beside the chat to the middle ("Open as main chat"). The input fields
	// keep it up to date, so the next one to show a conversation finds it.
	const drafts = new Map<string, { text: string; files: File[] }>();
	const keep = (id: string, text: string, files: File[]) => void (text || files.length ? drafts.set(id, { text, files }) : drafts.delete(id));
	// What was here when the page had to load itself again.
	if (typeof sessionStorage !== 'undefined') for (const [id, text] of Object.entries(takeTexts(sessionStorage))) keep(id, text, []);
	fieldSource(() => ({
		texts: Object.fromEntries([...drafts].map(([id, d]) => [id, d.text])),
		files: [...drafts.values()].some((d) => d.files.length > 0)
	}));
	unsentSource(() => {
		const all = [...drafts.values()];
		return { drafts: all.filter((d) => d.text.trim()).length, uploads: all.reduce((sum, d) => sum + d.files.length, 0) };
	});
</script>

<script lang="ts">
	import { heldLine } from '../logic/approval';
	import { tick, untrack } from 'svelte';
	import { useApp } from '../state/context';
	import { formatBytes } from '../logic/text';
	import { applyFormat, channelQuery, completeEmoji, completeMention, emojiQuery, formatOfKey, mentionQuery } from '../logic/compose-keys';
	import { channelSuggestions, commandQuery, completeCommand, suggestions } from '../logic/mentions';
	import { lastOwnToEdit, mayTakeFocus, pastedFiles } from '../logic/writing';
	import { takeFiles } from '../logic/drop-files';
	import { isField, overlayOpen, touchScreen } from '../field';
	import EmojiPicker from './EmojiPicker.svelte';
	import { popPanel } from '../logic/pop-menu';
	import Icon from './Icon.svelte';
	import { emojiSuggestions, parseToken, pickLabel, pickText, type Pick as EmojiPick } from '../logic/expressions';
	import ExprPicture from './ExprPicture.svelte';

	let {
		conversationId,
		placeholder,
		primary = false
	}: {
		conversationId: string;
		placeholder: string;
		/** The main chat's field: it takes the focus when its conversation is opened. */
		primary?: boolean;
	} = $props();
	const app = useApp();

	// svelte-ignore state_referenced_locally
	// svelte-ignore state_referenced_locally
	let text = $state(drafts.get(conversationId)?.text ?? '');
	// svelte-ignore state_referenced_locally
	let files = $state.raw<File[]>(drafts.get(conversationId)?.files ?? []);
	let area: HTMLTextAreaElement | undefined = $state();
	let fileInput: HTMLInputElement | undefined = $state();
	let emojiOpen = $state(false);
	const community = $derived(app.communityOf(conversationId));

	/** Puts the emoji at the cursor; a token gets a space after it so that typing goes on. */
	function insertEmoji(emoji: string) {
		app.noteEmoji(emoji);
		const add = parseToken(emoji) ? emoji + ' ' : emoji;
		const at = area?.selectionStart ?? text.length;
		const end = area?.selectionEnd ?? at;
		text = text.slice(0, at) + add + text.slice(end);
		emojiOpen = false;
		void tick().then(() => {
			area?.focus();
			area?.setSelectionRange(at + add.length, at + add.length);
		});
	}

	function sendSticker(id: string) {
		emojiOpen = false;
		void app.sendSticker(conversationId, id);
	}

	const hold = $derived(app.holds[conversationId]);
	// Asked while the chat is open: a hold begins and ends without the user doing anything.
	$effect(() => {
		const id = conversationId;
		untrack(() => void app.loadHold(id));
		const timer = setInterval(() => void app.loadHold(id), 3000);
		return () => clearInterval(timer);
	});
	const replyId = $derived(app.replyTo[conversationId]);
	const replyMsg = $derived(app.conversation(conversationId).messages.find((m) => m.id === replyId));
	const typing = $derived(app.typingNames(conversationId));

	// svelte-ignore state_referenced_locally
	let current = conversationId;
	$effect(() => {
		// Switch drafts when the conversation changes.
		const id = conversationId;
		if (id !== current) {
			current = id;
			text = drafts.get(id)?.text ?? '';
			files = drafts.get(id)?.files ?? [];
		}
	});
	// Only what this field changes: `current` is not tracked, so a switch keeps the new one.
	$effect(() => keep(current, text, files));
	// The channel picks follow the text: an emptied field forgets them.
	$effect(() => {
		const value = text;
		untrack(() => app.syncPicks(current, value, area?.selectionStart));
	});

	// What was written for a channel that is no longer private was not sent: here it is again.
	$effect(() => {
		if (app.returned?.conversationId !== conversationId || untrack(() => text.trim() || files.length > 0)) return;
		text = app.takeReturned(conversationId) ?? '';
	});

	// "Mention" in the user menu: `@name ` at the cursor (desktop `insert_mention`).
	let mentioned = app.mentionRequest?.n ?? 0;
	$effect(() => {
		const req = app.mentionRequest;
		if (!req || req.n === mentioned) return;
		mentioned = req.n;
		const add = `@${req.name} `;
		const at = area?.selectionStart ?? text.length;
		const end = area?.selectionEnd ?? at;
		text = text.slice(0, at) + add + text.slice(end);
		void tick().then(() => {
			area?.focus();
			area?.setSelectionRange(at + add.length, at + add.length);
		});
	});

	$effect(() => {
		void text;
		if (!area) return;
		// The row keeps its height while the field is measured: a list that grows for a moment is
		// scrolled up by the browser, and then no longer follows its end.
		const row = area.parentElement!;
		row.style.height = row.offsetHeight + 'px';
		area.style.height = 'auto';
		area.style.height = Math.min(area.scrollHeight, 200) + 'px';
		row.style.height = '';
	});

	/** Takes the focus, unless that would steal it or bring up a phone's keyboard unasked. After
	 * a moment: a dialog that is closing gives the focus back first. */
	function takeFocus(why: 'channel' | 'asked') {
		setTimeout(() => {
			const active = document.activeElement;
			const at = { touch: touchScreen(), inField: active !== area && isField(active), overlay: overlayOpen() };
			if (mayTakeFocus(why, at)) area?.focus();
		});
	}

	$effect(() => {
		void conversationId;
		if (primary) untrack(() => takeFocus('channel'));
	});

	$effect(() => {
		const asked = app.fieldRequest;
		if (asked?.id !== conversationId) return;
		app.fieldRequest = null;
		untrack(() => takeFocus(asked.why));
	});

	function submit() {
		if (!text.trim() && files.length === 0) return;
		const body = text;
		const attached = files;
		text = '';
		files = [];
		drafts.delete(conversationId);
		void app.send(conversationId, body, attached);
		area?.focus();
	}

	// The `/command`, `:emoji`, `#channel` or `@name` (people, roles, @everyone) suggestions for the word before the cursor.
	let cursor = $state(0);
	let selected = $state(0);
	let dismissed = $state(false);
	type Pick = { name: string; hint?: string; command: boolean; emoji?: EmojiPick; channel?: string; voice?: boolean };
	// What can be used is asked when a `:name` is begun.
	const typingEmoji = $derived(!!emojiQuery(text.slice(0, cursor).split('\n').pop() ?? ''));
	$effect(() => {
		if (typingEmoji) void app.loadUsableEmoji(conversationId);
	});
	const popup = $derived.by((): Pick[] => {
		if (dismissed) return [];
		const before = text.slice(0, cursor);
		const cq = before.includes('\n') ? null : commandQuery(before);
		if (cq !== null) {
			const commands = app.commandCandidates(conversationId, cq);
			if (commands.length) return commands.map((c) => ({ name: c.name, hint: c.description, command: true }));
		}
		const line = before.split('\n').pop() ?? '';
		const eq = emojiQuery(line);
		if (eq) {
			const emoji = emojiSuggestions(eq.query, app.offeredEmoji(conversationId));
			if (emoji.length) return emoji.map((e) => ({ name: pickLabel(e), command: false, emoji: e }));
		}
		const q = mentionQuery(line);
		const hq = channelQuery(line);
		// Whichever was typed last, if a channel matches it (names may contain both signs).
		if (hq && (!q || hq.at > q.at)) {
			const found = channelSuggestions(hq.query, app.channelRefs(conversationId));
			if (found.length) return found.map((c) => ({ name: c.name, command: false, channel: c.id, voice: c.voice, hint: c.category }));
		}
		return q ? suggestions(q.query, app.mentionables(conversationId)).map((m) => ({ name: m.name, command: false })) : [];
	});

	/** An emoji that cannot be used here: listed, dimmed, not picked. */
	const blocked = (p: Pick | undefined) => !!p?.emoji && 'custom' in p.emoji && p.emoji.custom.sendable === false;

	function pickMention(i: number) {
		const picked = popup[i];
		if (!picked || !area || blocked(picked)) return;
		const r = picked.emoji
			? completeEmoji(text, area.selectionStart, pickText(picked.emoji))
			: picked.command ? completeCommand(text, area.selectionStart, picked.name) : completeMention(text, area.selectionStart, picked.name, picked.channel ? '#' : '@');
		if (picked.channel) app.pickChannel(conversationId, picked.name, picked.channel, r.value.slice(0, r.cursor - picked.name.length - 2), r.value.slice(r.cursor));
		text = r.value;
		void tick().then(() => {
			area?.setSelectionRange(r.cursor, r.cursor);
			cursor = r.cursor;
			area?.focus();
		});
	}

	function format(f: NonNullable<ReturnType<typeof formatOfKey>>) {
		if (!area) return;
		const r = applyFormat(text, area.selectionStart, area.selectionEnd, f);
		text = r.value;
		void tick().then(() => area?.setSelectionRange(r.start, r.end));
	}

	/** Enter sends, Shift+Enter breaks the line, Ctrl+B/I/E format, Escape cancels; with
	 * suggestions open Enter and Tab pick one (desktop `compose_keys::binding`). Ctrl+Backspace and
	 * Ctrl+Delete remove a word, or just the selection, as the text field does by itself. */
	function onkeydown(e: KeyboardEvent) {
		if (e.isComposing) return;
		if (popup.length) {
			// On one that cannot be used, Enter sends what is typed.
			if ((e.key === 'Enter' || e.key === 'Tab') && !blocked(popup[selected])) {
				e.preventDefault();
				pickMention(selected);
				return;
			}
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				selected = (selected + (e.key === 'ArrowDown' ? 1 : popup.length - 1)) % popup.length;
				return;
			}
			if (e.key === 'Escape') {
				e.preventDefault();
				dismissed = true;
				return;
			}
		}
		if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
			const f = formatOfKey(e.key);
			if (f) {
				e.preventDefault();
				format(f);
				return;
			}
		}
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			submit();
		} else if (e.key === 'Escape' && replyId) {
			app.setReply(conversationId, undefined);
		} else if (e.key === 'ArrowUp' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !text && !files.length) {
			editLast(e);
		}
	}

	/** Arrow up in an empty field: the own last message is edited, by the button it has for that. */
	function editLast(e: KeyboardEvent) {
		const conv = app.conversation(conversationId);
		const last = conv.hasNewer ? undefined : lastOwnToEdit(conv.messages, app.me?.id ?? '');
		const button = last && area?.closest('[data-pane]')?.querySelector<HTMLElement>(`#msg-${CSS.escape(last.id)} [data-edit]`);
		if (!button) return;
		e.preventDefault();
		button.click();
	}

	function track() {
		cursor = area?.selectionStart ?? 0;
		dismissed = false;
		selected = 0;
	}

	function oninput() {
		track();
		if (text.trim()) app.notifyTyping(conversationId);
	}

	/** Adds chosen or pasted files; Enter then sends. */
	function attach(chosen: File[]) {
		const next = [...files];
		for (const f of chosen) {
			const why = app.mayAttach(conversationId, next.length, f.size);
			if (why) app.error = why;
			else next.push(f);
		}
		files = next;
		area?.focus();
	}

	function pick(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		attach(Array.from(input.files ?? []));
		input.value = '';
	}

	/** Files dropped anywhere on the conversation (its pane) are attached here. */
	let dropping = $state(false);
	function drops(node: HTMLElement) {
		const pane = node.closest<HTMLElement>('[data-pane]') ?? node;
		const end = takeFiles(pane, (on) => (dropping = on), ({ files, folder }) => {
			if (files.length) attach(files);
			if (folder) app.error = 'A folder cannot be sent. Drop the files in it instead.';
		});
		return { destroy: end };
	}

	function onpaste(e: ClipboardEvent) {
		const pasted = pastedFiles(Array.from(e.clipboardData?.files ?? []), e.clipboardData?.getData('text/plain') ?? '');
		if (!pasted.length) return;
		e.preventDefault();
		attach(pasted);
	}
</script>

<div class="composer" use:drops>
	{#if hold}
		<p class="held" role="status">{heldLine(hold)}</p>
	{/if}
	{#if replyId}
		<div class="reply">
			<Icon name="reply" size={14} />
			<span>
				Replying to <strong>{replyMsg ? app.writerName(replyMsg) : 'a message'}</strong>
				{#if replyMsg}<em>{app.snippetOf(replyMsg) || 'Attachment'}</em>{/if}
			</span>
			<button class="icon-btn" aria-label="Cancel reply" onclick={() => app.setReply(conversationId, undefined)}>
				<Icon name="x" size={14} />
			</button>
		</div>
	{/if}
	{#if files.length}
		<ul class="files" aria-label="Attachments to send">
			{#each files as f, i}
				<li class="chip">
					<Icon name="file" size={14} />
					<span>{f.name}</span>
					<small>{formatBytes(f.size)}</small>
					<button class="icon-btn" aria-label="Remove {f.name}" onclick={() => (files = files.filter((_, j) => j !== i))}>
						<Icon name="x" size={12} />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	{#if popup.length}
		<ul class="mentions" role="listbox" aria-label="Mention suggestions">
			{#each popup as p, i}
				<li role="option" aria-selected={i === selected}>
					<button class:sel={i === selected} aria-disabled={blocked(p) || undefined} onmousedown={(e) => { e.preventDefault(); pickMention(i); }}>{#if p.emoji}{#if 'custom' in p.emoji}<ExprPicture community={p.emoji.custom.communityId} id={p.emoji.custom.id} label=":{p.name}:" size={20} />{:else}<span aria-hidden="true">{p.emoji.unicode}</span>{/if} :{p.name}:{#if 'custom' in p.emoji && !p.emoji.custom.own}<small> {p.emoji.custom.sendable ? p.emoji.custom.communityName : "Can't send here"}</small>{/if}{:else if p.voice}<Icon name="speaker" size={14} /> {p.name}{:else}{p.command ? '/' : p.channel ? '#' : '@'}{p.name}{/if}{#if p.hint}<small> {p.hint}</small>{/if}</button>
				</li>
			{/each}
		</ul>
	{/if}
	<div class="row" class:dropping>
		{#if dropping}<div class="drop" role="status"><Icon name="clip" size={16} /> Drop to attach</div>{/if}
		<input bind:this={fileInput} type="file" multiple hidden onchange={pick} />
		<button class="icon-btn" aria-label="Attach a file" onclick={() => fileInput?.click()}>
			<Icon name="clip" />
		</button>
		<textarea
			data-message-field
			bind:this={area}
			bind:value={text}
			{onkeydown}
			{oninput}
			{onpaste}
			data-composer
			onkeyup={track}
			onclick={track}
			rows="1"
			{placeholder}
			aria-label={placeholder}
			maxlength="4000"
		></textarea>
		<div class="emojiwrap">
			<button class="icon-btn" data-picker-toggle aria-label="Emoji and stickers" aria-expanded={emojiOpen} onclick={() => (emojiOpen = !emojiOpen)}>
				<Icon name="smile" />
			</button>
			{#if emojiOpen}
				<div class="emojipop" use:popPanel={{ off: matchMedia('(max-width: 760px)').matches }}>
					<EmojiPicker {conversationId} onpick={insertEmoji} onsticker={sendSticker} onclose={() => (emojiOpen = false)} />
				</div>
			{/if}
		</div>
		<button class="icon-btn send" aria-label="Send message" disabled={!text.trim() && !files.length} onclick={submit}>
			<Icon name="send" />
		</button>
	</div>
	<div class="typing" aria-live="polite">{typing}&nbsp;</div>
</div>

<style>
	.held {
		margin: 0 0 6px;
		padding: 6px 10px;
		border-left: 3px solid var(--danger);
		background: var(--bg-elev);
		font-size: 0.875rem;
	}
	.mentions {
		list-style: none;
		margin: 0 0 0.25rem;
		padding: 0.25rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		background: var(--bg-raised);
	}
	.mentions button {
		width: 100%;
		text-align: left;
		border: 0;
		background: none;
		color: inherit;
		padding: 0.25rem 0.5rem;
		border-radius: var(--h-radius-sm);
		cursor: pointer;
	}
	.mentions button.sel {
		background: var(--bg-hover);
	}
	.mentions button[aria-disabled] {
		opacity: 0.45;
		cursor: default;
	}
	.emojiwrap {
		position: relative;
	}
	.emojipop {
		position: absolute;
		right: 0;
		bottom: 2.6rem;
		z-index: 20;
	}
	.composer {
		flex: none;
		padding: 0 1rem 0.25rem;
	}
	.row {
		display: flex;
		align-items: flex-end;
		gap: 0.25rem;
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-lg);
		background: var(--bg-raised);
	}
	.row:focus-within,
	.row.dropping {
		border-color: var(--accent);
	}
	.row.dropping {
		position: relative;
	}
	/* Over the field; the drag goes on to what is under it. */
	.drop {
		position: absolute;
		inset: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		border-radius: inherit;
		background: linear-gradient(var(--accent-soft), var(--accent-soft)), var(--bg-raised);
		color: var(--text);
		pointer-events: none;
	}
	textarea {
		flex: 1;
		/* One line is lower than the buttons of a phone; more lines leave the buttons at the last. */
		align-self: center;
		/* Firefox gives a textarea a min-content width (cols=20); without this the buttons are
		   pushed out of the row on a phone. */
		min-width: 0;
		min-height: 1.6rem;
		max-height: 200px;
		padding: 0.25rem 0.3rem;
		border: 0;
		outline: 0;
		background: none;
		resize: none;
		line-height: 1.4;
	}
	.send:not(:disabled) {
		color: var(--accent);
	}
	.send:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.reply {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: -4px;
		padding: 0.4rem 0.75rem 0.6rem;
		border-radius: 10px 10px 0 0;
		background: var(--bg-hover);
		color: var(--text-muted);
		font-size: 0.82rem;
	}
	.reply span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.reply em {
		margin-left: 0.4rem;
		color: var(--text-faint);
	}
	.files {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0 0 0.4rem;
		padding: 0;
		list-style: none;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.1rem 0.3rem 0.1rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		background: var(--bg-raised);
		font-size: 0.82rem;
	}
	.chip small {
		color: var(--text-faint);
	}
	.typing {
		height: 1.3rem;
		padding: 0.15rem 0.5rem 0;
		color: var(--text-muted);
		font-size: 0.78rem;
	}
	/* A phone: as wide as the message box, and never higher than what the keyboard leaves. */
	@media (max-width: 760px) {
		.emojiwrap {
			position: static;
		}
		.row {
			position: relative;
		}
		.emojipop {
			left: 0;
			bottom: calc(100% + 0.35rem);
			--picker-width: 100%;
			--picker-height: calc(var(--vvh, 100dvh) - 5.5rem);
		}
	}
</style>
