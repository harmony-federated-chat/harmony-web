// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

export type Token = { kind: 'text' | 'mention' | 'channel'; text: string };

const PATTERN = /(^|[^\w@#])([@#][\w-]+)/g;

/** Splits message text into plain text, @mentions and #channel references. */
export function tokenize(content: string): Token[] {
	const out: Token[] = [];
	let last = 0;
	for (const m of content.matchAll(PATTERN)) {
		const start = m.index + m[1].length;
		if (start > last) out.push({ kind: 'text', text: content.slice(last, start) });
		out.push({ kind: m[2][0] === '@' ? 'mention' : 'channel', text: m[2] });
		last = start + m[2].length;
	}
	if (last < content.length) out.push({ kind: 'text', text: content.slice(last) });
	return out;
}

export function formatBytes(n: number): string {
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
	return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
