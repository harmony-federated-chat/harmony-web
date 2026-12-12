// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `notif.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import { FOREVER, Settings, badge, effectiveLevel, muteNote, muted, updateFor, type Setting } from './notif.svelte';

const lvl = (level: Setting['level']): Setting => ({ level, mutedUntil: null });
const none: Setting = { level: null, mutedUntil: null };

describe('notification settings', () => {
	it('defaults are mentions in a community and all in a DM', () => {
		expect(effectiveLevel(none, none)).toBe('mentions');
		expect(effectiveLevel(none, null)).toBe('all');
	});

	it('channel beats community beats default', () => {
		expect(effectiveLevel(none, lvl('all'))).toBe('all');
		expect(effectiveLevel(lvl('none'), lvl('all'))).toBe('none');
		expect(effectiveLevel(lvl('all'), lvl('none'))).toBe('all');
		// A DM ignores nothing but its own setting.
		expect(effectiveLevel(lvl('none'), null)).toBe('none');
	});

	it('a mute ends by time and either scope silences', () => {
		const s = new Settings();
		s.apply({ scope: 'community', id: 'g', setting: { level: null, mutedUntil: 1000 } });
		expect(s.mutedIn('c', 'g', 999)).toBe(true);
		expect(s.mutedIn('c', 'g', 1000)).toBe(false);
		expect(s.mutedIn('c', 'h', 10)).toBe(false);
		s.apply({ scope: 'channel', id: 'c', setting: { level: null, mutedUntil: 500 } });
		expect(s.mutedIn('c', 'h', 10)).toBe(true);
		expect(s.mutedIn('c', 'h', 500)).toBe(false);
		expect(muted({ level: null, mutedUntil: 20 }, 10)).toBe(true);
	});

	it('muted or nothing hide unread but not mentions', () => {
		expect(badge(3, 1, 'mentions', false)).toEqual([3, 1]);
		expect(badge(3, 1, 'all', false)).toEqual([3, 1]);
		expect(badge(3, 1, 'none', false)).toEqual([0, 1]);
		expect(badge(3, 0, 'all', true)).toEqual([0, 0]);
		expect(badge(3, 2, 'all', true)).toEqual([0, 2]);
	});

	it('an empty change removes the setting', () => {
		const s = new Settings();
		const set = (setting: Setting) => ({ scope: 'channel' as const, id: 'c', setting });
		s.apply(set(lvl('none')));
		expect(s.channel('c').level).toBe('none');
		s.apply(set(none));
		expect(Object.keys(s.channels)).toEqual([]);
	});

	it('the badge of a channel follows the settings', () => {
		const s = new Settings();
		s.apply({ scope: 'channel', id: 'c', setting: lvl('none') });
		expect(s.channelBadge('c', 'g', [4, 2], 0)).toEqual([0, 2]);
		expect(s.channelBadge('d', 'g', [4, 2], 0)).toEqual([4, 2]);
	});

	it('choices become updates', () => {
		const now = 1_000_000;
		expect(updateFor({ level: 'none' }, now)).toEqual({ level: 'none' });
		// "Default" clears the level and leaves a mute alone.
		expect(updateFor({ level: null }, now)).toEqual({ level: null });
		expect(updateFor({ mute: { hours: 1 } }, now)).toEqual({ muted_until: now + 3_600_000 });
		expect(updateFor({ mute: { minutes: 15 } }, now)).toEqual({ muted_until: now + 900_000 });
		expect(updateFor({ mute: 'forever' }, now)).toEqual({ muted_until: FOREVER });
		expect(updateFor('unmute', now)).toEqual({ muted_until: null });
	});

	it('mute notes', () => {
		expect(muteNote(FOREVER, 0)).toBe('Muted until you unmute');
		expect(muteNote(90_000, 0)).toBe('Muted for 2 more min');
		expect(muteNote(3_600_000 * 2, 0)).toBe('Muted for 2 more h');
	});
});
