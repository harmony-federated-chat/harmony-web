// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The administrator's report inbox, and reporting a server. */

import type { OperatorReport } from '../backend/types';
import { reasonLabel } from './modtabs.svelte';

/** The domain of an address `name@domain`, without port; empty without one. */
export const domainOfAddress = (address: string) => (address.includes('@') ? address.slice(address.lastIndexOf('@') + 1).toLowerCase().replace(/:\d+$/, '') : '');

/** The server of somebody at `address`, when it is another one than `mine`'s; else `null`. */
export function otherServer(address: string, mine: string | undefined): string | null {
	const theirs = domainOfAddress(address);
	const own = domainOfAddress(mine ?? '');
	return theirs && own && theirs !== own ? theirs : null;
}

export const reportTitle = (r: OperatorReport) => (r.kind === 'request' || !r.reason ? 'Message request' : reasonLabel(r.reason));
export const reportAbout = (r: OperatorReport) => r.author ?? r.domain ?? 'unknown';
export const reportPlace = (r: OperatorReport) => {
	if (r.kind === 'server') return 'The whole server';
	if (!r.community) return 'Direct message';
	return r.community.deleted ? `${r.community.name || 'A community'} (deleted)` : r.community.name;
};
