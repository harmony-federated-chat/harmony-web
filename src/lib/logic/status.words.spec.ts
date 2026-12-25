// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { presenceWord } from './status';

describe('presence words', () => {
	it('say Invisible to oneself and Offline about others', () => {
		expect((['online', 'idle', 'dnd', 'offline'] as const).map((p) => presenceWord(p, true))).toEqual(['Online', 'Idle', 'Do not disturb', 'Invisible']);
		expect((['online', 'idle', 'dnd', 'offline'] as const).map((p) => presenceWord(p))).toEqual(['Online', 'Idle', 'Do not disturb', 'Offline']);
	});
});
