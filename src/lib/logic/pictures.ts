// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/**
 * Pictures (avatars, community icons and banners) by key: fetched once, kept as object URLs. A
 * picture that is still loading or failed to load shows as letters, so the cache only ever
 * answers "have it" or "not yet" (the desktop's `ImageCache`).
 */
export class PictureCache {
	// `null`: loading; `''`: failed.
	private entries = new Map<string, string | null>();

	/** The picture's URL, once it is loaded. */
	get(key: string): string | undefined {
		return this.entries.get(key) || undefined;
	}

	/** Whether the picture has to be fetched now. Only the first ask for a key says yes; a
	 * picture that is loading, loaded or failed is not asked for again. */
	request(key: string): boolean {
		if (this.entries.has(key)) return false;
		this.entries.set(key, null);
		return true;
	}

	/** The result of a fetch: its URL, or `null` if there is none or it failed. */
	loaded(key: string, url: string | null) {
		this.entries.set(key, url ?? '');
	}

	/** Drops the pictures whose key matches, so that the next ask fetches them again (after a
	 * new avatar or banner), and returns their keys. */
	forget(match: (key: string) => boolean): string[] {
		const keys = [...this.entries.keys()].filter(match);
		for (const k of keys) this.entries.delete(k);
		return keys;
	}

	/** Lets pictures that failed be fetched again (after a reconnect, say). */
	retryFailed() {
		for (const [k, v] of this.entries) if (v === '') this.entries.delete(k);
	}
}
