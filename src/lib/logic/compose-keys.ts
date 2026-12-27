// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * The composer's keys, the web side of the desktop's `compose_keys.rs`: the formatting shortcuts
 * (Ctrl+B, Ctrl+I, Ctrl+E) leave their markers in the text as typed (chat spec §2.9.6.7), and the
 * `@name` suggestions. Pure functions on the text and the selection of the textarea.
 */

export type Format = 'bold' | 'italic' | 'code';

const MARKER: Record<Format, string> = { bold: '**', italic: '*', code: '`' };

/** The format of a shortcut key (`b`, `i`, `e`), used with the command modifier. */
export function formatOfKey(key: string): Format | null {
	switch (key.toLowerCase()) {
		case 'b':
			return 'bold';
		case 'i':
			return 'italic';
		case 'e':
			return 'code';
		default:
			return null;
	}
}

export interface Edited {
	value: string;
	/** The selection after the edit. */
	start: number;
	end: number;
}

/** Wraps the selection (`start` to `end`) in the markers of `format` and keeps it selected, or,
 * with nothing selected, inserts a pair of markers with the cursor between them. A selection
 * over several lines made code gets a fenced block. */
export function applyFormat(value: string, start: number, end: number, format: Format): Edited {
	const inner = value.slice(start, end);
	const [open, close] = inner.includes('\n') && format === 'code' ? ['```\n', '\n```'] : [MARKER[format], MARKER[format]];
	return {
		value: value.slice(0, start) + open + inner + close + value.slice(end),
		start: start + open.length,
		end: start + open.length + inner.length
	};
}

/** What the user is typing right now, if it is an `@` mention: where the `@` is in the text
 * before the cursor (one line) and what follows it. */
export function mentionQuery(lineBeforeCursor: string): { at: number; query: string } | null {
	const at = lineBeforeCursor.lastIndexOf('@');
	if (at < 0) return null;
	// An @ inside a word (an address) is not a mention.
	if (at > 0 && !/\s/.test(lineBeforeCursor[at - 1])) return null;
	const query = lineBeforeCursor.slice(at + 1);
	if ([...query].length > 32 || query.includes('@') || /\s$/.test(query)) return null;
	return { at, query };
}

/** The same for a `#` channel link. A `#` followed by a space, or by another `#`, is a heading. */
export function channelQuery(lineBeforeCursor: string): { at: number; query: string } | null {
	const at = lineBeforeCursor.lastIndexOf('#');
	if (at < 0) return null;
	if (at > 0 && !/\s/.test(lineBeforeCursor[at - 1])) return null;
	const query = lineBeforeCursor.slice(at + 1);
	if ([...query].length > 32 || /^\s|\s$/.test(query)) return null;
	return { at, query };
}

/** Replaces the typed `@query` (or `#query`) that ends at `cursor` with `@name ` (desktop
 * `complete_mention`). */
export function completeMention(value: string, cursor: number, name: string, sign: '@' | '#' = '@'): { value: string; cursor: number } {
	const found = (sign === '#' ? channelQuery : mentionQuery)(value.slice(0, cursor).split('\n').pop() ?? '');
	if (!found) return { value, cursor };
	const lineStart = cursor - (value.slice(0, cursor).split('\n').pop() ?? '').length;
	const from = lineStart + found.at;
	const picked = `${sign}${name} `;
	return { value: value.slice(0, from) + picked + value.slice(cursor), cursor: from + picked.length };
}

/** The `:name` being typed (desktop `richtext::emoji_query`): the text after the last `:` of the
 * line before the cursor, when the `:` is not behind a letter or digit (so `10:30` and `https://`
 * are not) and 2 to 32 name characters follow. */
export function emojiQuery(lineBeforeCursor: string): { at: number; query: string } | null {
	const at = lineBeforeCursor.lastIndexOf(':');
	if (at < 0) return null;
	if (at > 0 && /[\p{L}\p{N}]/u.test(lineBeforeCursor[at - 1])) return null;
	const query = lineBeforeCursor.slice(at + 1);
	return /^[A-Za-z0-9_]{2,32}$/.test(query) ? { at, query } : null;
}

/** Replaces the typed `:query` that ends at `cursor` with `text` (an emoji or its token), with no
 * space after it. */
export function completeEmoji(value: string, cursor: number, text: string): { value: string; cursor: number } {
	const line = value.slice(0, cursor).split('\n').pop() ?? '';
	const found = emojiQuery(line);
	if (!found) return { value, cursor };
	const from = cursor - line.length + found.at;
	return { value: value.slice(0, from) + text + value.slice(cursor), cursor: from + text.length };
}
