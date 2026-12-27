// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { EmojiPicture, Id, Reaction } from '../backend/types';

/** How many reacted: the server's count, or the people known. */
export const reactionCount = (r: Reaction): number => r.count ?? r.userIds.length;

export function hasReacted(reaction: Reaction, userId: Id): boolean {
	return reaction.me ?? reaction.userIds.includes(userId);
}

/** What tells a reaction apart: the server's tag (two may show the same emoji), else its emoji. */
export const reactionKey = (r: Reaction): string => r.tag ?? r.emoji;

/** This account's reaction taken back, or added: with the reaction `tag` if there is one, else
 * with the first of `emoji`. */
export function toggleReaction(reactions: Reaction[], emoji: string, userId: Id, tag?: string): Reaction[] {
	const existing = reactions.find((r) => (tag ? r.tag === tag : r.emoji === emoji));
	if (!existing) return [...reactions, { emoji, userIds: [userId] }];
	const counted = existing.count !== undefined;
	if (hasReacted(existing, userId)) {
		return reactions
			.map((r) =>
				r === existing
					? {
							...r,
							userIds: r.userIds.filter((u) => u !== userId),
							...(counted ? { count: (r.count ?? 1) - 1, me: false } : {})
						}
					: r
			)
			.filter((r) => reactionCount(r) > 0);
	}
	return reactions.map((r) =>
		r === existing
			? { ...r, userIds: [...r.userIds, userId], ...(counted ? { count: (r.count ?? 0) + 1, me: true } : {}) }
			: r
	);
}

/** The pictures of a reaction with those of a new one, each once. */
function withPictures(have: EmojiPicture[] | undefined, more: EmojiPicture[] | undefined): EmojiPicture[] | undefined {
	if (!more?.length) return have;
	const out = [...(have ?? [])];
	for (const p of more) if (!out.some((x) => x.digest === p.digest && x.id === p.id)) out.push(p);
	return out;
}

/** A reaction added or removed (a `reaction.changed` event): the count is the server's, `me` follows
 * this account's own change. A new reaction needs its emoji. */
export function applyReactionEvent(
	reactions: Reaction[],
	e: { tag: string; emoji?: string; pictures?: EmojiPicture[]; userId: Id; added: boolean; count: number },
	meId: Id
): Reaction[] {
	const mine = e.userId === meId;
	// Else the one shown before its tag was known.
	const existing = reactions.find((r) => r.tag === e.tag) ?? reactions.find((r) => !r.tag && e.emoji !== undefined && r.emoji === e.emoji);
	if (!existing) {
		if (!e.added || !e.emoji) return reactions;
		const pictures = withPictures(undefined, e.pictures);
		return [...reactions, { emoji: e.emoji, userIds: [], count: e.count, tag: e.tag, me: mine, ...(pictures ? { pictures } : {}) }];
	}
	const pictures = withPictures(existing.pictures, e.pictures);
	return reactions
		.map((r) => (r === existing ? { ...r, tag: e.tag, count: e.count, me: mine ? e.added : (r.me ?? false), ...(pictures ? { pictures } : {}) } : r))
		.filter((r) => reactionCount(r) > 0);
}
