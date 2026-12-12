// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Small rules of the profile page and the own profile (desktop `app/profile.rs`, `picker.rs`,
 * `view_profile.rs`). */

/** The most a picture can be (desktop `MAX_IMAGE_BYTES`). */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** The bio as typed, ready to save: trailing blank lines and spaces go, the rest stays. */
export const bioText = (typed: string) => typed.trimEnd();

/** Why a chosen picture cannot be used, or `null`. */
export function checkImage(file: Pick<File, 'type' | 'size' | 'name'>): string | null {
	if (file.size > MAX_IMAGE_BYTES) {
		return `${file.name} is larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB, the most a picture can be.`;
	}
	if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
		return `${file.name} is not a PNG, JPEG or WebP picture.`;
	}
	return null;
}

/** `2026-12-31` for a time, in the zone `offsetMin` minutes from UTC. */
export function dateText(ms: number, offsetMin: number): string {
	return new Date(ms + offsetMin * 60_000).toISOString().slice(0, 10);
}
