// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** What people read when something fails, and how long it stays on screen. */

export const DENIED_TEXT = 'You may not do that here.';
export const PIN_DENIED_TEXT = 'Only moderators can pin messages here.';
export const UNPIN_DENIED_TEXT = 'Only moderators can unpin messages here.';

/** The front of the library's error as it displays itself: `MissingPermission (403): `. */
const CODE_PREFIX = /^[A-Z]\w*(?:\(".*?"\))? \(\d{3}\): /;
const NO_PERMISSION = /missing permission \w+|do not have the permission for this/i;

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Whether the server refused because this account may not. The web library gives no error code
 * for an answer of the server, only its status and text, so the text is what tells. */
export function isDenied(e: unknown): boolean {
	const { code, status } = (e ?? {}) as { code?: string; status?: number };
	const text = messageOf(e);
	if (code === 'MISSING_PERMISSION' || /^MissingPermission\b/.test(text) || NO_PERMISSION.test(text)) return true;
	return status === 403 && /^The server refused this/.test(text);
}

/** Quoted values and long keys out of an error's text: nothing of a message goes to the console. */
export function redact(text: string): string {
	return text.replace(/(["'`])(?:(?!\1).){2,}\1/g, '$1…$1').replace(/[A-Za-z0-9+/_=-]{32,}/g, '…');
}

/** An error for people: no codes, statuses or names of permissions. The whole of it goes to the
 * console. */
export function plainText(e: unknown): string {
	const raw = messageOf(e);
	const { name, status } = (e ?? {}) as { name?: string; status?: number };
	console.warn('[harmony]', [name, status].filter(Boolean).join(' '), redact(raw));
	if (isDenied(e)) return DENIED_TEXT;
	return raw.replace(CODE_PREFIX, '').replace(/^The server refused this \([^)]*\)\.$/, 'The server refused this.');
}

export type ToastKind = 'note' | 'error';

/** How long a message of the app stays. */
export const toastMs = (kind: ToastKind) => (kind === 'error' ? 12_000 : 6_000);

/** How far from the bottom of the window a message stands: above every text field on screen
 * (`tops` of them), and a little off the bottom without one. */
export function toastBottom(height: number, tops: number[]): number {
	return tops.length ? Math.max(24, height - Math.min(...tops) + 8) : 24;
}
