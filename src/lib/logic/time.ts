// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Times as the browser shows them: its language, and with it its 12 or 24 hour clock. */

/** The languages of the browser, for every date and time said; none: the runtime's own. */
export function languages(): string[] | undefined {
	const l = globalThis.navigator?.languages?.filter(isLanguage);
	return l?.length ? l : undefined;
}

/** Whether `Intl` takes it: it throws on `C`, `en_US.UTF-8` and the like. */
function isLanguage(tag: string): boolean {
	try {
		Intl.getCanonicalLocales(tag);
		return true;
	} catch {
		return false;
	}
}

/** The time of day. */
export const clockTime = (ts: number): string => new Date(ts).toLocaleTimeString(languages(), { timeStyle: 'short' });

/** The date and the time of day. */
export const dateAndTime = (ts: number): string =>
	new Date(ts).toLocaleString(languages(), { dateStyle: 'medium', timeStyle: 'short' });
