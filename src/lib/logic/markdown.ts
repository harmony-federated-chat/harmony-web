// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Messages and bios are Markdown (chat spec §2.9.6, parsed by the core's `parseMarkdown`). What the
// renderer (`Markdown.svelte`) decides lives here, ported from the desktop's mdview.rs: nothing is
// loaded from the text, links show their target next to the label, and only http and https
// targets can be clicked.

import type { MdBlock, MdInline } from '../backend/types';

/** What the renderer needs to know about the viewer's side of the text. */
export interface MdContext {
	userName(fid: string): string;
	/** Whether the mention is of this account (drawn stronger). */
	isMe(fid: string): boolean;
	/** A role's name, `undefined` when it was deleted. */
	roleName(id: string): string | undefined;
	/** A role's CSS colour. */
	roleColor(id: string): string | undefined;
	channelName(id: string): string | undefined;
	/** Opens the channel of a link that was pressed. */
	openChannel(id: string, e: MouseEvent): void;
	/** A custom emoji of the open community: its picture, once loaded. `undefined` for any other,
	 * which stays `:name:`. */
	emoji(id: string): { url?: string } | undefined;
}

export const defaultContext: MdContext = {
	userName: (fid) => fid,
	isMe: () => false,
	roleName: () => undefined,
	roleColor: () => undefined,
	channelName: () => undefined,
	openChannel: () => {},
	emoji: () => undefined
};

const text = (v: string): MdBlock[] => [{ t: 'paragraph', c: [{ t: 'text', v }] }];

/** The blocks of the core parser's JSON. If it cannot be read, `fallback` is shown as plain text. */
export function parseDoc(json: string, fallback = ''): MdBlock[] {
	try {
		const doc: unknown = JSON.parse(json);
		if (Array.isArray(doc)) return doc as MdBlock[];
	} catch {
		// shown as plain text below
	}
	return text(fallback);
}

/** The target of a link if it can be clicked: only `http` and `https` can (spec §2.9.6.5). */
export function safeUrl(url: string): string | null {
	try {
		const u = new URL(url);
		return (u.protocol === 'http:' || u.protocol === 'https:') && url.trim() === url && /^https?:/i.test(url) ? url : null;
	} catch {
		return null;
	}
}

/** The number of every spoiler of a message, in reading order (nested ones after their outer). */
export function numberSpoilers(blocks: MdBlock[]): Map<object, number> {
	const out = new Map<object, number>();
	const inlines = (nodes: MdInline[]) => {
		for (const n of nodes) {
			if (n.t === 'spoiler') out.set(n, out.size);
			if ('c' in n) inlines(n.c);
		}
	};
	const walk = (bs: MdBlock[]) => {
		for (const b of bs) {
			if (b.t === 'paragraph' || b.t === 'heading') inlines(b.c);
			else if (b.t === 'quote') walk(b.c);
			else if (b.t === 'list')
				for (const it of b.items) {
					inlines(it.c);
					walk(it.sub);
				}
		}
	};
	walk(blocks);
	return out;
}

const ONLY_EMOJI = /^(?:[0-9#*]️?⃣|\p{Extended_Pictographic}|\p{Regional_Indicator}|[‍️\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}])+$/u;

/** Whether the message is one paragraph of emoji, Unicode or custom, and white space: it is drawn
 * big. */
export function emojiOnly(blocks: MdBlock[]): boolean {
	if (blocks.length !== 1 || blocks[0].t !== 'paragraph') return false;
	let any = false;
	for (const n of blocks[0].c) {
		if (n.t === 'emoji') any = true;
		else if (n.t === 'text') {
			const s = n.v.replace(/\s+/gu, '');
			if (s === '') continue;
			if (!ONLY_EMOJI.test(s)) return false;
			any = true;
		} else return false;
	}
	return any;
}

/** The text of some inlines (to compare a link's label with its target). */
export function plainOf(nodes: MdInline[]): string {
	let out = '';
	for (const n of nodes) {
		if (n.t === 'text' || n.t === 'code') out += n.v;
		else if (n.t === 'br') out += '\n';
		else if ('c' in n) out += plainOf(n.c);
		else if (n.t === 'emoji') out += `:${n.name}:`;
	}
	return out;
}
