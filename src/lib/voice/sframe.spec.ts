// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { SframeWorker } from './sframe';

describe('SframeWorker.attach without RTCRtpScriptTransform (V1r6, v1g 5)', () => {
	it('takes the encoded streams of a receiver once, even if its track event fires again', () => {
		const posted: unknown[] = [];
		vi.stubGlobal('Worker', class { postMessage(m: unknown) { posted.push(m); } });
		let calls = 0;
		const receiver = {
			createEncodedStreams() {
				if (++calls > 1) throw new Error('InvalidStateError');
				return { readable: {}, writable: {} };
			}
		};
		const w = new SframeWorker(() => {}, () => {});
		w.attach(receiver as never, 'recv', 'video', '3');
		expect(() => w.attach(receiver as never, 'recv', 'video', '3')).not.toThrow();
		expect(calls).toBe(1);
		expect(posted.filter((m) => (m as { type: string }).type === 'streams')).toHaveLength(1);
	});
});
