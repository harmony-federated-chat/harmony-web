// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Which emoji this user reacts with and types, so that the quick reactions on a message and the
// "Frequently used" part of the picker show their own favourites. Ported from the desktop's
// emoji_usage.rs. Kept per account on this device (`localStorage`); the server never sees it.

/** Quick reactions for someone who has not used any emoji yet. */
export const DEFAULT_QUICK = ['👍', '❤️', '😂'] as const;

/** How many emoji are remembered; the least used go first. */
export const KEEP = 200;

/** A use counts half as much after this long. */
const HALF_LIFE_MS = 14 * 24 * 3600 * 1000;

export interface Use {
	count: number;
	/** When it was last used, in Unix milliseconds. */
	last: number;
}

/** How much a use counts now: its count, halved for every half-life since its last use. */
function score(u: Use, now: number): number {
	return u.count * 2 ** (-Math.max(0, now - u.last) / HALF_LIFE_MS);
}

export class EmojiUsage {
	/** The emoji as sent (a Unicode emoji or a `<:name:id>` token) and its use. */
	used: Record<string, Use> = {};

	/** `emoji` was used at `now`. */
	record(emoji: string, now: number): void {
		const u = (this.used[emoji] ??= { count: 0, last: now });
		u.count += 1;
		u.last = now;
		while (Object.keys(this.used).length > KEEP) {
			let worst: string | undefined;
			let low = Infinity;
			for (const [k, v] of Object.entries(this.used)) {
				const s = score(v, now);
				if (s < low) [worst, low] = [k, s];
			}
			if (worst === undefined) break;
			delete this.used[worst];
		}
	}

	/** Up to `n` emoji, the most used first, recent uses weighing more than old ones. Only those
	 * `usable` accepts (custom emoji of another community can't be used here). */
	top(n: number, now: number, usable: (emoji: string) => boolean): string[] {
		return Object.entries(this.used)
			.filter(([k]) => usable(k))
			.sort(([, a], [, b]) => score(b, now) - score(a, now) || b.last - a.last)
			.slice(0, n)
			.map(([k]) => k);
	}

	/** The three quick reactions: the favourites, filled up with the defaults. */
	quick(now: number, usable: (emoji: string) => boolean): string[] {
		const out = this.top(3, now, usable);
		for (const d of DEFAULT_QUICK) {
			if (out.length === 3) break;
			if (!out.includes(d)) out.push(d);
		}
		return out;
	}

	toJSON(): { used: Record<string, Use> } {
		return { used: this.used };
	}

	/** Reads what `toJSON` wrote; anything damaged is left out. */
	static parse(text: string | null): EmojiUsage {
		const out = new EmojiUsage();
		try {
			const raw = (JSON.parse(text ?? '') as { used?: Record<string, Partial<Use>> }).used ?? {};
			for (const [k, v] of Object.entries(raw)) {
				if (typeof v?.count === 'number' && typeof v.last === 'number' && v.count > 0) out.used[k] = { count: v.count, last: v.last };
			}
		} catch {
			// no file yet, or not JSON: nobody has favourites
		}
		return out;
	}
}
