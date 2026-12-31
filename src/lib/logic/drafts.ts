// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** What was written and chosen but not sent, by conversation. It survives switching conversations,
 * and goes with its conversation from beside the chat to the middle ("Open as main chat"). The
 * message fields keep it up to date, so the next one to show a conversation finds it. */
export const drafts = new Map<string, { text: string; files: File[] }>();

export const keepDraft = (id: string, text: string, files: File[]): void =>
	void (text || files.length ? drafts.set(id, { text, files }) : drafts.delete(id));
