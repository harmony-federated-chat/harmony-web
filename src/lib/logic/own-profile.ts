// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Rules of the signed profiles (harmony-chat §2.11.7) that the screens share. */

import type { OwnProfile, ProfileFields } from '../backend/types';

/** On the card of a profile that is shown as it was checked last. */
export const DOUBT_NOTE = 'Could not be checked just now. It may be an older version.';
export const CHANGED_NOTE = 'Your profile changed. Try again.';

/** What to pass for `change`: all four fields, so that the profile is signed. Of an invalid one,
 * a field that shows as empty may not be: it is left alone, unless the user is asked about it. */
export function editValues(own: OwnProfile, change: Partial<ProfileFields>): Partial<ProfileFields> {
	const all: Partial<ProfileFields> = { ...own.fields };
	if (own.invalid) {
		for (const key of Object.keys(own.fields) as (keyof ProfileFields)[]) {
			if (!own.fields[key] && own.toConfirm?.[key] === undefined) delete all[key];
		}
	}
	return { ...all, ...change };
}

/** What a picture counts as on the screen: its id once loaded, `''` if there is none, and nothing
 * while it is loading or could not be. */
export const seenPicture = (id: string, url: string | undefined): string | undefined => (id === '' ? '' : url ? id : undefined);
