// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The mark for a device that its user did not approve, in the list of pins as in the timeline.
import { expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import type { DeviceMark } from '../backend/types';
import PinsPanel from './PinsPanel.svelte';

const shown: { device?: DeviceMark } = {};
vi.mock('../state/context', () => ({
	useApp: () => ({
		isHidden: () => false,
		pinsOf: () => [{ pinnedBy: 'b', message: { id: 'm', authorId: 'a', conversationId: 'c', content: 'hi', createdAt: 1, device: shown.device } }],
		deviceMark: (m: { device?: DeviceMark }) => m.device,
		userName: (id: string) => id,
		nameAt: (_c: string, id: string) => id,
		writerName: (m: { authorId: string }) => m.authorId,
		markdown: () => [],
		mdContext: () => ({})
	})
}));

const pins = () => render(PinsPanel, { props: { conversationId: 'c', onjump: () => {} } }).body;

it('a pinned message says what is known of its device', () => {
	expect(pins()).not.toContain('device');
	shown.device = 'unapproved';
	expect(pins()).toContain("Sent from a device that isn't approved");
	shown.device = 'unchecked';
	expect(pins()).toContain("Couldn't check this device yet");
});
