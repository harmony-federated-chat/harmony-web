// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Backend } from './backend';
import { MockBackend } from './mock';

export type { Backend } from './backend';
export * from './types';

/**
 * The one place that picks the backend. Swap this for the real protocol
 * backend once it exists.
 */
export function createBackend(): Backend {
	return new MockBackend();
}
