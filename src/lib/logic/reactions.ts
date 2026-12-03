// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Reaction } from '../backend/types';

export function hasReacted(reaction: Reaction, userId: Id): boolean {
	return reaction.userIds.includes(userId);
}

export function toggleReaction(reactions: Reaction[], emoji: string, userId: Id): Reaction[] {
	const existing = reactions.find((r) => r.emoji === emoji);
	if (!existing) return [...reactions, { emoji, userIds: [userId] }];
	if (hasReacted(existing, userId)) {
		return reactions
			.map((r) => (r === existing ? { ...r, userIds: r.userIds.filter((u) => u !== userId) } : r))
			.filter((r) => r.userIds.length > 0);
	}
	return reactions.map((r) => (r === existing ? { ...r, userIds: [...r.userIds, userId] } : r));
}
