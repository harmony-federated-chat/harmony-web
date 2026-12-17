// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { endsOurCall } from './disconnect';

const gone = (connection_id: string, over: Partial<{ channel_id: string; to_channel_id: string | null }> = {}) => ({
	channel_id: 'c1',
	connection_id,
	to_channel_id: null,
	...over
});

describe('endsOurCall', () => {
	it('ends the call when the host ended our connection', () => {
		expect(endsOurCall(gone('new'), { channel: 'c1', connection: 'new' })).toBe(true);
	});

	it('ignores an earlier connection of this device being replaced by our join (V1p: reload, then join)', () => {
		// The reloaded page is the same session as the old one, so the host tells it that the old
		// connection was replaced, before or after the answer to its own join.
		expect(endsOurCall(gone('old'), { channel: 'c1', connection: 'new' })).toBe(false);
		expect(endsOurCall(gone('old'), { channel: 'c1', connection: null })).toBe(false);
	});

	it('ends the call when the host ends the id the join callback just set, before the join answered (V1r6)', () => {
		expect(endsOurCall(gone('new'), { channel: 'c1', connection: 'new' })).toBe(true);
	});

	it('ignores other channels and moves', () => {
		expect(endsOurCall(gone('new', { channel_id: 'c9' }), { channel: 'c1', connection: 'new' })).toBe(false);
		expect(endsOurCall(gone('new', { to_channel_id: 'c2' }), { channel: 'c1', connection: 'new' })).toBe(false);
		expect(endsOurCall(gone('new'), { channel: null, connection: null })).toBe(false);
	});
});
