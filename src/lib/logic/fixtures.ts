// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Message } from '../backend/types';

export function msg(id: string, over: Partial<Message> = {}): Message {
	return {
		id,
		conversationId: 'c1',
		authorId: 'u1',
		content: 'hi ' + id,
		createdAt: 1_000_000,
		reactions: [],
		attachments: [],
		delivery: 'sent',
		...over
	};
}
