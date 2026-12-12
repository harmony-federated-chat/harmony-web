// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Reaction } from '../backend/types';

/** How many reacted: the server's count, or the people known. */
export const reactionCount = (r: Reaction): number => r.count ?? r.userIds.length;

export function hasReacted(reaction: Reaction, userId: Id): boolean {
	return reaction.me ?? reaction.userIds.includes(userId);
}

export function toggleReaction(reactions: Reaction[], emoji: string, userId: Id): Reaction[] {
	const existing = reactions.find((r) => r.emoji === emoji);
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

/** A reaction added or removed (a `reaction.changed` event): the count is the server's, `me` follows
 * this account's own change. A new reaction needs its emoji. */
export function applyReactionEvent(
	reactions: Reaction[],
	e: { tag: string; emoji?: string; userId: Id; added: boolean; count: number },
	meId: Id
): Reaction[] {
	const mine = e.userId === meId;
	const existing = reactions.find((r) => r.tag === e.tag || (e.emoji !== undefined && r.emoji === e.emoji));
	if (!existing) {
		if (!e.added || !e.emoji) return reactions;
		return [...reactions, { emoji: e.emoji, userIds: [], count: e.count, tag: e.tag, me: mine }];
	}
	return reactions
		.map((r) => (r === existing ? { ...r, tag: e.tag, count: e.count, me: mine ? e.added : (r.me ?? false) } : r))
		.filter((r) => reactionCount(r) > 0);
}
