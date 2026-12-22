// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** What the mute and deafen buttons of a call say. A press changes the user's own choice, so the
 * label follows that; a moderator's mute or deafen only shows in the icon and the tooltip. */
interface Flags {
	selfMute: boolean;
	selfDeaf: boolean;
	muted: boolean;
	deafened: boolean;
}

export function muteButton(c: Flags) {
	const label = c.selfMute ? 'Unmute' : 'Mute';
	return { label, title: c.muted && !c.selfMute ? 'A moderator muted you. Mute yourself too' : label };
}

export function deafenButton(c: Flags) {
	const label = c.selfDeaf ? 'Undeafen' : 'Deafen';
	return { label, title: c.deafened && !c.selfDeaf ? 'A moderator deafened you. Deafen yourself too' : label };
}
