// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { toDmInvite, toNotifSettings, toPrivacy, toReceiptSettings, toSetting } from './wasm-prefs';

describe('account settings of the chat client', () => {
	it('notification settings are keyed by community and channel', () => {
		const s = toNotifSettings({
			communities: [{ community_id: 'g', channel_id: null, level: 'all', muted_until: null }],
			channels: [{ community_id: 'g', channel_id: 'c', level: null, muted_until: 5 }]
		});
		expect(s).toEqual({ communities: { g: { level: 'all', mutedUntil: null } }, channels: { c: { level: null, mutedUntil: 5 } } });
		expect(toSetting({ community_id: null, channel_id: 'c', level: 'none', muted_until: null })).toEqual({ level: 'none', mutedUntil: null });
	});

	it('privacy and receipt settings', () => {
		expect(toPrivacy({ dm_from: 'community', communities: { g: false } })).toEqual({ dmFrom: 'community', communities: { g: false } });
		expect(toReceiptSettings({ send: false, overrides: { d: true } })).toEqual({ send: false, overrides: { d: true } });
	});

	it('a personal invite has a link on the server', () => {
		expect(toDmInvite({ code: 'abc', uses: 1, max_uses: 3, expires_at: 9 }, 'https://chat.example.org/')).toEqual({
			code: 'abc',
			link: 'https://chat.example.org/invite/abc',
			expiresAt: 9,
			uses: 1,
			maxUses: 3
		});
		expect(toDmInvite({ code: 'x' }, 'https://h').maxUses).toBeNull();
	});
});
