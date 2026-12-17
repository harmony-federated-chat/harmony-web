// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Whether a `voice.disconnect` ends this page's call (and not an earlier connection of the same
 * device: a reloaded page is the same session as before, so it hears that the host replaced the
 * old connection when it joins, and must not drop its new call because of it). */
export function endsOurCall(
	e: { channel_id: string; connection_id: string; to_channel_id: string | null },
	own: { channel: string | null; connection: string | null }
): boolean {
	if (e.to_channel_id || e.channel_id !== own.channel) return false;
	// The id is only set once the host told us ours (the join callback), so before that nothing matches.
	return own.connection !== null && e.connection_id === own.connection;
}
