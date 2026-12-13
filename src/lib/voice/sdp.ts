// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** SDP touch-ups for the offers this page makes to the host. */

/** Header extensions the host does not use (it needs the mid, rid, audio level and transport-wide
 * sequence numbers, harmony-voice §4.4). Chromium gives these the ids the host's offer already
 * took for `repaired-rtp-stream-id`, and then refuses its own offer ("codec collision for header
 * extension id"), so they are left out. */
const UNUSED = ['video-layers-allocation', 'dependency-descriptor'];

export function dropExtensions(sdp: string): string {
	return sdp
		.split('\r\n')
		.filter((l) => !(l.startsWith('a=extmap:') && UNUSED.some((u) => l.includes(u))))
		.join('\r\n');
}
