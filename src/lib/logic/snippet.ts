// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The one-line preview of a message (reply references, the reply bar), ported from the desktop's
// `snippet_with` (state.rs). The formatting is stripped by the core's `markdownPlainText`
// (chat spec §2.9.6.6): spoilers are hidden and mentions show as names.

const MAX = 80;

/** The plain text as one line, cut at 80 characters. */
export function snippet(plain: string): string {
	const line = plain.split(/\s+/u).filter(Boolean).join(' ');
	const chars = [...line];
	return chars.length > MAX ? chars.slice(0, MAX).join('') + '...' : line;
}
