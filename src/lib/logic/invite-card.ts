// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cards under a message with invite links: which links get one, and which load by themselves.

import type { MdBlock, MdInline } from '../backend/types';
import { linkHost, serverOrigin, validCode } from './invite';

export interface InviteRef {
	code: string;
	/** The server of the invite; `null`: the own one. */
	host: string | null;
}

const MAX_CARDS = 3;

/** The targets of the links, in reading order. Code has none, and a spoiler's stay hidden. */
function* links(blocks: MdBlock[]): Generator<string> {
	function* inline(nodes: MdInline[]): Generator<string> {
		for (const n of nodes) {
			if (n.t === 'link') yield n.url;
			else if ('c' in n && n.t !== 'spoiler') yield* inline(n.c);
		}
	}
	for (const b of blocks) {
		if (b.t === 'paragraph' || b.t === 'heading') yield* inline(b.c);
		else if (b.t === 'quote') yield* links(b.c);
		else if (b.t === 'list')
			for (const item of b.items) {
				yield* inline(item.c);
				yield* links(item.sub);
			}
	}
}

/** The invite of a link `https://<server>/invite/<code>[?host=]`, or `null`. */
function inviteOf(link: string, homes: string[]): InviteRef | null {
	try {
		const url = new URL(link);
		// The same rule as for a typed server: https, but for localhost.
		if (!serverOrigin(url.origin)) return null;
		const path = /^\/invite\/([^/]+)\/?$/.exec(url.pathname);
		const code = path && decodeURIComponent(path[1]);
		if (!code || !validCode(code)) return null;
		const host = linkHost(url.searchParams.get('host') ?? url.host);
		if (!host) return null;
		return { code, host: homes.some((h) => h.toLowerCase() === host) ? null : host };
	} catch {
		return null;
	}
}

export const inviteKey = (i: InviteRef) => `${i.host ?? ''} ${i.code}`;

/** The invites a message links to: each once, three at most. `homes`: the names of the own server. */
export function inviteLinks(blocks: MdBlock[], homes: string[]): InviteRef[] {
	const out = new Map<string, InviteRef>();
	for (const link of links(blocks)) {
		const invite = inviteOf(link, homes);
		if (invite) out.set(inviteKey(invite), invite);
		if (out.size === MAX_CARDS) break;
	}
	return [...out.values()];
}

/** Loading tells the server the reader's address: by itself only for the own server and the
 * connected ones, and never for a message request or a blocked person. */
export function loadsAlone(i: InviteRef, at: { connected: Set<string>; request: boolean; blocked: boolean }): boolean {
	return !at.request && !at.blocked && (i.host === null || at.connected.has(i.host));
}
