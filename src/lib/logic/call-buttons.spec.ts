// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { deafenButton, muteButton } from './call-buttons';

const call = (c: Partial<Parameters<typeof muteButton>[0]> = {}) => ({ selfMute: false, selfDeaf: false, muted: false, deafened: false, ...c });

describe('call buttons', () => {
	it('say what a press does: the own choice', () => {
		expect(muteButton(call())).toEqual({ label: 'Mute', title: 'Mute' });
		expect(muteButton(call({ selfMute: true, muted: true }))).toEqual({ label: 'Unmute', title: 'Unmute' });
		expect(deafenButton(call())).toEqual({ label: 'Deafen', title: 'Deafen' });
		expect(deafenButton(call({ selfDeaf: true, selfMute: true, muted: true, deafened: true }))).toEqual({ label: 'Undeafen', title: 'Undeafen' });
	});

	it("a moderator's mute or deafen does not turn the label around", () => {
		// The press mutes or deafens the user: "Unmute" and "Undeafen" would be the opposite.
		const held = call({ muted: true, deafened: true });
		expect(muteButton(held)).toEqual({ label: 'Mute', title: 'A moderator muted you. Mute yourself too' });
		expect(deafenButton(held)).toEqual({ label: 'Deafen', title: 'A moderator deafened you. Deafen yourself too' });
	});
});
