// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What the page says about where writing goes (the decisions are in logic/writing.ts). Every
// conversation on screen is in an element with `data-pane`, with its own text field.

/** The text field of the conversation `el` is in (the main one, a lane, a thread). */
export const paneField = (el: Element | null | undefined) =>
	el?.closest('[data-pane]')?.querySelector<HTMLTextAreaElement>('textarea[data-composer]') ?? null;

const NOT_TEXT = ['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'reset', 'color'];

/** Whether `el` takes what is typed. */
export function isField(el: Element | null): boolean {
	if (el instanceof HTMLInputElement) return !NOT_TEXT.includes(el.type);
	return el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable);
}

/** Whether a dialog, a menu or a picker is open. */
export const overlayOpen = () => !!document.querySelector('dialog[open], [role="menu"], [role="dialog"], .picker, .emojipop');

/** A screen worked with fingers: a focused field would bring up the keyboard. */
export const touchScreen = () => matchMedia('(pointer: coarse)').matches;

/** A Svelte action: the field just opened has the cursor, at the end of its text. */
export function focusAtEnd(el: HTMLTextAreaElement) {
	el.focus();
	el.setSelectionRange(el.value.length, el.value.length);
}
