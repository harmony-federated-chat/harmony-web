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

/** A number with its word: "1 member", "2 members". */
export const counted = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "just now", "5 minutes ago", "2 days ago" (desktop `format_ago`). */
export function formatAgo(now: number, then: number): string {
	const secs = Math.max(0, Math.floor((now - then) / 1000));
	if (secs < 45) return 'just now';
	if (secs < 3600) return `${counted(Math.floor((secs + 30) / 60), 'minute')} ago`;
	if (secs < 86_400) return `${counted(Math.floor(secs / 3600), 'hour')} ago`;
	return `${counted(Math.floor(secs / 86_400), 'day')} ago`;
}
