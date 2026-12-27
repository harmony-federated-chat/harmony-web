// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Rules of the signed profiles (harmony-chat §2.11.7) that the screens share. */

import type { OwnProfile, ProfileFields } from '../backend/types';
import { bioText } from './profile';

/** The lines on a card about a profile that is not as it should be. One that was never signed has
 * none. */
export const UNCHECKED_NOTE = 'Could not be checked just now.';
/** Of a profile that is shown as it was checked last. */
export const DOUBT_NOTE = `${UNCHECKED_NOTE} It may be an older version.`;
export const UNSIGNED_NOTE = 'This profile was signed before, but is not now.';
export const INVALID_NOTE = 'This profile is not right, so only the address is shown.';

/** The bio to save, or `null` if the field was not touched or says what is stored already. */
export function bioEdit(typed: string | null, stored: string): string | null {
	if (typed === null) return null;
	const bio = bioText(typed);
	return bio === bioText(stored) ? null : bio;
}

/** What a picture counts as on the screen: its id once loaded, `''` if there is none, and nothing
 * while it is loading or could not be. */
export const seenPicture = (id: string, url: string | undefined): string | undefined => (id === '' ? '' : url ? id : undefined);

/** The bio that `el` shows, if all of it can be read there: not cut, and no spoiler covered. */
export function seenBio(el: { scrollHeight: number; clientHeight: number; querySelector(selector: string): unknown }, text: string): string | null {
	return el.scrollHeight > el.clientHeight + 1 || el.querySelector('.spoiler.hidden') ? null : text;
}

/** What a screen with all of the profile on it shows: the pictures once they are loaded. */
export function wholeSeen(fields: ProfileFields, avatar: string | undefined, banner: string | undefined): Partial<ProfileFields> {
	const seen: Partial<ProfileFields> = { name: fields.name, bio: fields.bio };
	const pictures = { avatar: seenPicture(fields.avatar, avatar), banner: seenPicture(fields.banner, banner) };
	if (pictures.avatar !== undefined) seen.avatar = pictures.avatar;
	if (pictures.banner !== undefined) seen.banner = pictures.banner;
	return seen;
}

/** What the account panel shows of the own profile: `name` as drawn there (`whole`: not cut) and
 * the avatar, once loaded. */
export function panelSeen(own: OwnProfile, name: string, whole: boolean, avatar: string | undefined): Partial<ProfileFields> {
	const seen: Partial<ProfileFields> = {};
	if (own.invalid) return seen;
	if (whole && name === own.displayName) seen.name = own.fields.name;
	const picture = seenPicture(own.fields.avatar, avatar);
	if (picture !== undefined) seen.avatar = picture;
	return seen;
}
