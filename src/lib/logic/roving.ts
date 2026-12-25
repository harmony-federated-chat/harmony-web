// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The keys of the message list: it is one stop for Tab, arrows move in it. */

export type Move = { stop: number } | { inner: number } | { past: 'start' | 'end' } | null;

/** What `key` does with the focus on message `at` of `count`: `inside` says which of its buttons
 * has it (`inner: null`: the message itself) and how many it has. */
export function rove(key: string, at: number, inside: { inner: number | null; count: number } | null, count: number): Move {
	const inner = inside?.inner ?? null;
	const buttons = inside?.count ?? 0;
	if (key === 'ArrowUp') return at > 0 ? { stop: at - 1 } : { past: 'start' };
	if (key === 'ArrowDown') return at < count - 1 ? { stop: at + 1 } : { past: 'end' };
	if (key === 'Escape') return inner === null ? null : { stop: at };
	if (!buttons) return null;
	if (key === 'ArrowRight') return { inner: inner === null ? 0 : (inner + 1) % buttons };
	if (key === 'ArrowLeft') return { inner: inner === null ? buttons - 1 : (inner + buttons - 1) % buttons };
	return key === 'Enter' && inner === null ? { inner: 0 } : null;
}
