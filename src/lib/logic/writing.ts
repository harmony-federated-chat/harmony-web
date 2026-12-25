// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Where writing goes: which message arrow up edits, what a key pressed outside a field does, and
 * when a text field takes the focus by itself. */
import type { Message } from '../backend/types';

/** The message arrow up edits: one's own last one, if it may be edited (not an older one instead). */
export function lastOwnToEdit(messages: Message[], me: string): Message | undefined {
	const last = messages.findLast((m) => m.authorId === me);
	if (!last || last.webhook || last.sticker) return;
	return last.delivery === 'sent' || last.delivery === 'unverified' ? last : undefined;
}

export interface Key {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	altKey: boolean;
	isComposing: boolean;
	defaultPrevented: boolean;
}

/** Whether a key pressed outside a field starts writing in the text field. `field`: the focus is in
 * something that takes text; `overlay`: a dialog, menu or picker is open. */
export function startsTyping(e: Key, at: { field: boolean; overlay: boolean }): boolean {
	if (at.field || at.overlay || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return false;
	// Space presses buttons and scrolls; a message does not start with one.
	return [...e.key].length === 1 && e.key !== ' ';
}

/** Whether a text field takes the focus: because its channel was opened, or because the person
 * asked for something that is written there. On a phone opening a channel brings no keyboard. */
export function mayTakeFocus(why: 'channel' | 'asked', at: { touch: boolean; inField: boolean; overlay: boolean }): boolean {
	if (at.overlay) return false;
	return why === 'asked' || (!at.touch && !at.inField);
}

/** The files of a paste. Word processors and spreadsheets add a picture of the text that was
 * copied (browsers call it `image.png`): then it is the text that is meant. */
export function pastedFiles(files: File[], text: string): File[] {
	return text && files.every((f) => f.name === 'image.png') ? [] : files;
}
