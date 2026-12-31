// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What a hand-over to another tab would lose: the components that hold unsent things say how
// many. Only counts leave the tab.

import type { Unsent } from '../backend/owner';

const sources = new Set<() => Partial<Unsent>>();

/** Adds a source of counts; call what it returns to take it away. */
export function unsentSource(source: () => Partial<Unsent>): () => void {
	sources.add(source);
	return () => void sources.delete(source);
}

/** The texts in the message fields, by conversation, and whether files are chosen there. */
export interface Fields {
	texts: Record<string, string>;
	files: boolean;
}
let fields: () => Fields = () => ({ texts: {}, files: false });

/** Says what is in the message fields. */
export const fieldSource = (source: () => Fields) => void (fields = source);
export const messageFields = (): Fields => fields();

/** The sum of `more` and every source; undefined if there is nothing. */
export function countUnsent(more: Partial<Unsent> = {}): Unsent | undefined {
	const all = { messages: 0, drafts: 0, uploads: 0 };
	for (const counts of [more, ...[...sources].map((s) => s())]) {
		all.messages += counts.messages ?? 0;
		all.drafts += counts.drafts ?? 0;
		all.uploads += counts.uploads ?? 0;
	}
	return all.messages || all.drafts || all.uploads ? all : undefined;
}

/** The warning before "Use it here anyway". */
export function unsentText({ messages, drafts, uploads }: Unsent): string {
	const some = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
	const parts = [
		...some(messages, 'unsent message', 'unsent messages'),
		...some(drafts, 'unsent draft', 'unsent drafts'),
		...some(uploads, 'file not yet sent', 'files not yet sent')
	];
	const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
	return `The other tab has ${list}. ${messages + drafts + uploads === 1 ? 'It is' : 'They are'} lost if you continue here.`;
}
