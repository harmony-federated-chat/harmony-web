// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { watch } from './tile-actions';

describe('watch', () => {
	it('reports the tile as not visible when it is removed (V1r6)', () => {
		vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
		vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
		vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
		const report = vi.fn();
		const action = watch({ clientWidth: 300 } as HTMLElement, { id: 't1', report });
		action.destroy();
		expect(report).toHaveBeenLastCalledWith('t1', 0, false);
	});
});
