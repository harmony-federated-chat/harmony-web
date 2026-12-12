// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `automation.rs` tests for "Approve a sign-in" and "Sign in with
// another device", for the web.
import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import { APPROVE_WARNING, ApproveFlow, DeviceSignInFlow, initialApprove, initialDeviceSignIn, normalizeUserCode } from './sign-in';

type Calls = Partial<Record<keyof Backend, (...args: never[]) => Promise<unknown> | unknown>>;
const be = (c: Calls) => c as unknown as Backend;

describe('approving the code of another device', () => {
	it('the code is normalised like core does', () => {
		expect(normalizeUserCode('bcdf ghjk')).toBe('BCDF-GHJK');
		expect(normalizeUserCode('bcdfghjk')).toBe('BCDF-GHJK');
		expect(normalizeUserCode('not a code')).toBeNull();
		expect(normalizeUserCode('AEIO-AEIO')).toBeNull();
	});

	it('a code is looked up before it can be approved', async () => {
		const answers: string[] = [];
		const flow = new ApproveFlow(
			be({
				previewSignIn: async () => ({ device: 'Living room TV', expiresIn: 500 }),
				approveSignIn: async (c: string) => void answers.push(`approve ${c}`),
				denySignIn: async (c: string) => void answers.push(`deny ${c}`)
			}),
			initialApprove()
		);
		const ui = flow.ui;
		await flow.answer(true);
		expect(answers, 'approving without having seen what it is does nothing').toEqual([]);
		flow.input('not a code');
		await flow.lookup();
		expect(ui.notice).toContain('eight letters and digits');
		flow.input('bcdf ghjk');
		const run = flow.lookup();
		expect(ui.busy).toBe(true);
		await run;
		expect(ui.code).toBe('BCDF-GHJK');
		expect(ui.request?.device).toBe('Living room TV');
		await flow.answer(true);
		expect(answers).toEqual(['approve BCDF-GHJK']);
		expect(ui.done && ui.request === null && ui.code === '' && !ui.busy).toBe(true);
		expect(ui.notice).toBe('Approved. The other device is signing in.');
		flow.input('B');
		expect(ui.done).toBe(false);
	});

	it('refusing says so, and a failure shows its reason', async () => {
		let fail = false;
		const flow = new ApproveFlow(
			be({
				previewSignIn: async () => ({ device: 'Tablet', expiresIn: 60 }),
				denySignIn: async () => (fail ? Promise.reject(new Error('no')) : undefined)
			}),
			initialApprove()
		);
		flow.input('BCDFGHJK');
		await flow.lookup();
		await flow.answer(false);
		expect(flow.ui.notice).toBe('Refused. The other device will not be signed in.');
		expect(flow.ui.done).toBe(false);
		fail = true;
		flow.input('BCDFGHJK');
		await flow.lookup();
		await flow.answer(false);
		expect(flow.ui.notice).toBe('no');
		expect(flow.ui.busy).toBe(false);
	});

	it('the warning says what approving gives', () => {
		expect(APPROVE_WARNING).toContain('full access to your account');
	});
});

describe('signing in with another device', () => {
	const code = { code: 'BCDF-GHJK', url: 'https://chat.example.org/device?user_code=BCDF-GHJK', expiresIn: 600 };

	it('shows a code and a QR code, and can be cancelled', async () => {
		let cancelled = 0;
		let finished!: () => void;
		const flow = new DeviceSignInFlow(
			be({
				startDeviceSignIn: async () => code,
				qrCode: () => ({ size: 1, modules: [true] }),
				finishDeviceSignIn: () => new Promise<void>((r) => (finished = r)),
				cancelDeviceSignIn: () => void cancelled++
			}),
			initialDeviceSignIn(),
			async () => {}
		);
		await flow.start();
		expect(flow.ui.code?.code).toBe('BCDF-GHJK');
		expect(flow.ui.qr).not.toBeNull();
		flow.cancel();
		expect(flow.ui.open).toBe(false);
		expect(cancelled).toBe(1);
		finished();
	});

	it('an approved device signs in (and the page moves on)', async () => {
		let moved = 0;
		const flow = new DeviceSignInFlow(
			be({ startDeviceSignIn: async () => code, qrCode: () => null, finishDeviceSignIn: async () => {}, cancelDeviceSignIn: () => {} }),
			initialDeviceSignIn(),
			async () => void moved++
		);
		await flow.start();
		await Promise.resolve();
		await new Promise((r) => setTimeout(r, 0));
		expect(moved).toBe(1);
		expect(flow.ui.open).toBe(false);
	});

	it('a failed sign-in shows the reason and offers another try', async () => {
		const flow = new DeviceSignInFlow(
			be({
				startDeviceSignIn: async () => code,
				qrCode: () => null,
				finishDeviceSignIn: async () => Promise.reject(new Error('The sign-in was refused.')),
				cancelDeviceSignIn: () => {}
			}),
			initialDeviceSignIn(),
			async () => {}
		);
		await flow.start();
		await new Promise((r) => setTimeout(r, 0));
		expect(flow.ui.error).toBe('The sign-in was refused.');
		expect(flow.ui.open).toBe(true);
	});

	it('a cancelled sign-in that ends later does not show an error or sign in', async () => {
		let moved = 0;
		let fail!: (e: Error) => void;
		const flow = new DeviceSignInFlow(
			be({
				startDeviceSignIn: async () => code,
				qrCode: () => null,
				finishDeviceSignIn: () => new Promise<void>((_, r) => (fail = r)),
				cancelDeviceSignIn: () => {}
			}),
			initialDeviceSignIn(),
			async () => void moved++
		);
		await flow.start();
		flow.cancel();
		fail(new Error('The sign-in was cancelled.'));
		await new Promise((r) => setTimeout(r, 0));
		expect(flow.ui.error).toBeNull();
		expect(moved).toBe(0);
	});
});
