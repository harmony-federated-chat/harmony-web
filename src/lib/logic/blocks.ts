// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** What a block hides on the blocker's side (harmony-chat §5.6). The words are the desktop's.
 * A hidden message gives no unread mark, mention number or notification either. */

import type { DirectConversation, Id, Message } from '../backend/types';

/** Whether the message is from a blocked person. A webhook's message is not a person's. */
export const isBlockedMessage = (m: Pick<Message, 'authorId' | 'webhook'>, blocked: readonly Id[], me: Id): boolean =>
	!m.webhook && m.authorId !== me && blocked.includes(m.authorId);

/** A conversation of only the two of you with a blocked person; a group stays. */
export const isBlockedDm = (dm: DirectConversation, blocked: readonly Id[], me: Id): boolean =>
	dm.kind === 'dm' && dm.memberIds.some((id) => id !== me && blocked.includes(id));

export const listedDms = (dms: DirectConversation[], blocked: readonly Id[], me: Id): DirectConversation[] =>
	dms.filter((d) => !isBlockedDm(d, blocked, me)).sort((a, b) => b.lastMessageAt - a.lastMessageAt);

/** The line in the place of one or several hidden messages in a row. */
export const blockedLine = (n: number): string => (n === 1 ? 'Message from somebody you blocked' : `${n} messages from somebody you blocked`);

/** What "Show" is called where it is read out. */
export const showLabel = (count: number) => `Show ${blockedLine(count).replace(/^M/, 'm')}`;

/** Gives the keyboard to what "Show" brought back. */
export function focusShown(id: string) {
	const el = document.getElementById(id);
	if (!el) return;
	if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
	el.focus();
}
