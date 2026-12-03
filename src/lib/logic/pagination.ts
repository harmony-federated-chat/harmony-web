// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Message } from '../backend/types';
import { compareMessages } from './optimistic';

/** Merges a page of older messages into the loaded list, without duplicates. */
export function mergeOlder(list: Message[], older: Message[]): Message[] {
	const ids = new Set(list.map((m) => m.id));
	return [...older.filter((m) => !ids.has(m.id)), ...list].sort(compareMessages);
}

/** Cursor for the next "load older" request. */
export function oldestLoadedId(list: Message[]): Id | undefined {
	return list.find((m) => !m.id.startsWith('pending:'))?.id;
}
