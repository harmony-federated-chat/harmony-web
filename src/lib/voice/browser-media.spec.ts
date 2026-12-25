// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./sframe', () => ({
	scriptTransform: () => true,
	SframeWorker: class {
		static last: { closed: boolean; catchUp: () => void };
		closed = false;
		constructor(public catchUp: () => void) {
			(this.constructor as unknown as { last: unknown }).last = this;
		}
		attach() {}
		close() {
			this.closed = true;
		}
	}
}));

import { BrowserMedia, type MediaHooks } from './browser-media';
import { SframeWorker } from './sframe';

function held() {
	const elements: { removed: boolean; srcObject: unknown }[] = [];
	vi.stubGlobal('document', {
		createElement: () => {
			const el = { removed: false, srcObject: null as unknown, play: async () => {}, remove: () => (el.removed = true) };
			elements.push(el);
			return el;
		},
		body: { append: () => {} }
	});
	vi.stubGlobal('MediaStream', class {
		constructor(private tracks: unknown[]) {}
		getTracks() {
			return this.tracks;
		}
	});
	vi.stubGlobal('RTCPeerConnection', class {
		closed = false;
		onnegotiationneeded: unknown = null;
		onconnectionstatechange: unknown = null;
		onicecandidate: unknown = null;
		ontrack: unknown = null;
		close() {
			this.closed = true;
		}
	});
	const hooks = { negotiationNeeded: vi.fn(), state: vi.fn(), candidate: vi.fn(), remote: vi.fn(), keys: vi.fn(), catchUp: vi.fn(), unverified: vi.fn() };
	const media = new BrowserMedia([], hooks as MediaHooks, null);
	const pc = media.pc as unknown as { closed: boolean; ontrack: ((e: unknown) => void) | null; onnegotiationneeded: unknown; onconnectionstatechange: unknown; onicecandidate: unknown };
	pc.ontrack!({ transceiver: { mid: '1' }, receiver: {}, track: { kind: 'audio', addEventListener: () => {} } });
	const sframe = (SframeWorker as unknown as { last: { closed: boolean; catchUp: () => void } }).last;
	return { media, pc, hooks, elements, sframe };
}

describe('BrowserMedia held while a leave is on its way', () => {
	afterEach(() => void vi.unstubAllGlobals());

	it('is silent and reports nothing at once, and stays open until released', () => {
		const { media, pc, hooks, elements, sframe } = held();
		const release = media.hold();
		expect(elements[0]).toMatchObject({ removed: true, srcObject: null });
		expect([pc.onconnectionstatechange, pc.onnegotiationneeded, pc.onicecandidate, pc.ontrack]).toEqual([null, null, null, null]);
		sframe.catchUp();
		expect(hooks.catchUp).not.toHaveBeenCalled();
		media.close();
		expect([pc.closed, sframe.closed]).toEqual([false, false]);
		release();
		expect([pc.closed, sframe.closed]).toEqual([true, true]);
	});
});
