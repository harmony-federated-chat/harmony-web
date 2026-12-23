// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { countUnsent, unsentSource, unsentText } from './unsent';

describe('what a hand-over would lose', () => {
	it('adds up what the sources hold, and nothing is nothing', () => {
		expect(countUnsent()).toBeUndefined();
		const a = unsentSource(() => ({ drafts: 1, uploads: 2 }));
		const b = unsentSource(() => ({ drafts: 1 }));
		expect(countUnsent({ messages: 3 })).toEqual({ messages: 3, drafts: 2, uploads: 2 });
		a();
		b();
		expect(countUnsent({ messages: 0 })).toBeUndefined();
	});

	it('says it in words', () => {
		expect(unsentText({ messages: 2, drafts: 0, uploads: 0 })).toBe('The other tab has 2 unsent messages. They are lost if you continue here.');
		expect(unsentText({ messages: 0, drafts: 1, uploads: 0 })).toBe('The other tab has 1 unsent draft. It is lost if you continue here.');
		expect(unsentText({ messages: 1, drafts: 2, uploads: 3 })).toBe(
			'The other tab has 1 unsent message, 2 unsent drafts and 3 files not yet sent. They are lost if you continue here.'
		);
	});
});
