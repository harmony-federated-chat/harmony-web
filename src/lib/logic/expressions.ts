// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Custom emoji, stickers and the emoji picker's search (harmony-chat §2.16), ported from the
// desktop's expressions.rs.

import type { CustomEmoji, Id, Sticker } from '../backend/types';
import { UNICODE_EMOJI } from './emoji-data';

/** Longest and shortest name of an emoji or sticker (spec §2.16.1). */
export const NAME_MIN = 2;
export const NAME_MAX = 32;
/** Longest sticker description. */
export const DESCRIPTION_MAX = 100;
/** Bytes of an emoji picture and of a sticker picture, and the counts per community (spec §7). */
export const EMOJI_BYTES = 512 * 1024;
export const STICKER_BYTES = 1024 * 1024;
export const MAX_STATIC_EMOJI = 50;
export const MAX_ANIMATED_EMOJI = 50;
export const MAX_STICKERS = 30;

/** What the picker shows in its grid. */
export type Pick = { custom: OfferedEmoji } | { unicode: string; words: string };

/** A custom emoji as offered: with the community it is from, and `sendable: false` if it cannot
 * be used where it is offered. */
export type OfferedEmoji = CustomEmoji & { communityId?: Id; communityName?: string; own?: boolean; sendable?: boolean };

/** What goes into the message or the reaction: `<:name:id>` for a custom emoji. */
export function token(e: CustomEmoji): string {
	return `<:${e.name}:${e.id}>`;
}

export const pickText = (p: Pick): string => ('custom' in p ? token(p.custom) : p.unicode);

const cleanQuery = (q: string) => q.trim().replace(/^:+|:+$/g, '').toLowerCase();

/** The emoji matching `query` (a part of a name or a keyword; case, spaces and colons do not
 * matter): the community's custom emoji first, then the Unicode ones. */
export function searchEmoji(query: string, custom: readonly OfferedEmoji[]): Pick[] {
	const q = cleanQuery(query);
	return [
		...custom.filter((e) => e.name.includes(q)).map((e): Pick => ({ custom: e })),
		...UNICODE_EMOJI.filter(([, words]) => q === '' || words.includes(q)).map(([unicode, words]): Pick => ({ unicode, words }))
	];
}

/** The stickers whose name or description contains `query`. */
export function searchStickers(query: string, stickers: readonly Sticker[]): Sticker[] {
	const q = cleanQuery(query);
	return stickers.filter((s) => s.name.includes(q) || s.description.toLowerCase().includes(q));
}

const isNameChar = (c: string) => /^[a-z0-9_]$/.test(c);

/** The longest `<...>` token that is looked for: hostile text is not scanned to its end each time. */
const TOKEN_MAX = 256;

/** Turns `:name:` of known emoji into `<:name:id>`. Text inside an existing `<...>` token and
 * things like `12:30:45` are left alone. */
export function expandShortcodes(text: string, emoji: readonly CustomEmoji[]): string {
	const chars = [...text];
	let out = '';
	for (let i = 0; i < chars.length; ) {
		if (chars[i] === '<') {
			// An existing token: copy up to its `>`.
			let end = i;
			while (end < chars.length && end - i < TOKEN_MAX && chars[end] !== '>' && !/\s/.test(chars[end])) end++;
			if (chars[end] === '>') {
				out += chars.slice(i, end + 1).join('');
				i = end + 1;
				continue;
			}
		}
		if (chars[i] === ':' && (i === 0 || !/[\p{L}\p{N}]/u.test(chars[i - 1]))) {
			let len = 0;
			while (i + 1 + len < chars.length && isNameChar(chars[i + 1 + len])) len++;
			if (chars[i + 1 + len] === ':' && len >= NAME_MIN && len <= NAME_MAX) {
				const name = chars.slice(i + 1, i + 1 + len).join('');
				const e = emoji.find((x) => x.name === name);
				if (e) {
					out += token(e);
					i += len + 2;
					continue;
				}
			}
		}
		out += chars[i];
		i++;
	}
	return out;
}

/** `null` when `name` is a valid name of an emoji or sticker, else what is wrong. */
export function checkName(name: string): string | null {
	const n = [...name].length;
	return n >= NAME_MIN && n <= NAME_MAX && [...name].every(isNameChar) ? null : `A name is ${NAME_MIN} to ${NAME_MAX} characters: a-z, 0-9 and _.`;
}

/** A name to start from, made of a file name: `Party Parrot.gif` is `party_parrot`. */
export function suggestName(fileName: string): string {
	const dot = fileName.lastIndexOf('.');
	const stem = dot >= 0 ? fileName.slice(0, dot) : fileName;
	let name = [...stem.toLowerCase()].map((c) => (isNameChar(c) ? c : '_')).join('');
	name = name.slice(0, NAME_MAX).replace(/^_+|_+$/g, '');
	return [...name].length < NAME_MIN ? '' : name;
}

/** An emoji or sticker name as typed, kept to what names allow (`a-z0-9_`): capitals become small
 * letters, spaces and dashes become `_`, anything else is dropped. */
export function typedName(typed: string): string {
	return [...typed]
		.map((c) => (/[a-z0-9_]/.test(c) ? c : /[A-Z]/.test(c) ? c.toLowerCase() : c === ' ' || c === '-' ? '_' : ''))
		.join('');
}

/** `{name, id}` of a `<:name:id>` token. */
export function parseToken(text: string): { name: string; id: string } | null {
	const m = /^<:([^:<>]+):([^:<>]+)>$/.exec(text);
	return m ? { name: m[1], id: m[2] } : null;
}

/** The `:name:` of an emoji given as `<:name:id>`; anything else as it is. */
export function emojiLabel(emoji: string): string {
	const t = parseToken(emoji);
	return t ? `:${t.name}:` : emoji;
}

/** Most entries in the `:name` suggestion list. */
export const EMOJI_SUGGESTIONS = 8;

/** The suggestions for a typed `:query` (no colon): custom emoji first, then Unicode, at most
 * `EMOJI_SUGGESTIONS`. */
export function emojiSuggestions(query: string, custom: readonly OfferedEmoji[]): Pick[] {
	return searchEmoji(query, custom).slice(0, EMOJI_SUGGESTIONS);
}

/** For every beginning of an emoji's keywords, the emoji that start with it. */
const beginnings = new Map<string, Set<string>>();
for (const [glyph, words] of UNICODE_EMOJI) {
	const own = words.split(' ');
	for (let k = 1; k <= own.length; k++) {
		const start = own.slice(0, k).join(' ');
		beginnings.set(start, (beginnings.get(start) ?? new Set()).add(glyph));
	}
}

/** The fewest first keywords of the emoji (as `_`-joined) that no other emoji starts with. */
function shortestLabel(glyph: string, words: string): string {
	const own = words.split(' ');
	for (let k = 1; k <= own.length; k++) {
		const others = beginnings.get(own.slice(0, k).join(' '));
		if (!others || [...others].every((g) => g === glyph)) return own.slice(0, k).join('_');
	}
	return own.join('_');
}

/** The name a Unicode emoji is listed under: its first keywords, as few as make it differ from
 * every other emoji's (`party_celebrate`, `party_popper`, never two `party`), joined by `_`; a
 * final twin gets its table index. */
export function unicodeLabel(glyph: string, words: string): string {
	const label = shortestLabel(glyph, words);
	const twin = UNICODE_EMOJI.some(([g, w]) => g !== glyph && shortestLabel(g, w) === label);
	const i = UNICODE_EMOJI.findIndex(([g]) => g === glyph);
	return twin && i >= 0 ? `${label}_${i}` : label;
}

/** What a suggestion row shows: the `name` of a custom emoji, a unique name of a Unicode one. */
export const pickLabel = (p: Pick): string => ('custom' in p ? p.custom.name : unicodeLabel(p.unicode, p.words));
