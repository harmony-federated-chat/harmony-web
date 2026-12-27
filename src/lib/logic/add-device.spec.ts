// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The steps of "Add a device" (desktop `add_device.rs`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Backend } from '../backend/backend';
import type { AccessLink, SignInNotice } from '../backend/types';
import { AddDeviceFlow, APPROVE_AFTER_MS, initialAddDevice, stepNumber } from './add-device';

const notice = (session: string, approved = false, method = 'new_device_link'): SignInNotice => ({ session, device: 'Phone', method, at: 0, approved });

function setup(over: Partial<Backend> = {}) {
	let made = 0;
	const cancelled: string[] = [];
	const toasts: string[] = [];
	const backend = {
		newDeviceLink: async (): Promise<AccessLink> => (made++, { url: `http://id/lc/c${made}`, code: `c${made}`, expiresAt: Date.now() + 15 * 60_000 }),
		cancelNewDeviceLink: async (code: string) => void cancelled.push(code),
		...over
	} as unknown as Backend;
	const flow = new AddDeviceFlow(backend, initialAddDevice(), (t) => void toasts.push(t));
	return { flow, ui: flow.ui, cancelled, toasts, made: () => made };
}

describe('add a device', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('opening makes no code', () => {
		const { flow, ui, made } = setup();
		flow.start();
		expect([ui.open, ui.step, ui.link, made()]).toEqual([true, 'choose', null, 0]);
	});

	it('phone makes the code at once, computer only on Next', async () => {
		const phone = setup();
		phone.flow.start();
		await phone.flow.choose('phone');
		expect([phone.ui.step, phone.ui.link?.code, phone.made()]).toEqual(['scan', 'c1', 1]);
		const computer = setup();
		computer.flow.start();
		await computer.flow.choose('computer');
		expect([computer.ui.step, computer.made()]).toEqual(['open', 0]);
		await computer.flow.next();
		expect([computer.ui.step, computer.ui.link?.code, computer.made()]).toEqual(['code', 'c1', 1]);
		expect([stepNumber('choose'), stepNumber('open'), stepNumber('code'), stepNumber('done')]).toEqual([1, 2, 2, 3]);
	});

	it('back goes one step and cancels a shown code', async () => {
		const { flow, ui, cancelled } = setup();
		flow.start();
		await flow.choose('computer');
		await flow.next();
		flow.back();
		expect([ui.step, ui.link, cancelled]).toEqual(['open', null, ['c1']]);
		flow.back();
		expect(ui.step).toBe('choose');
		await flow.choose('phone');
		flow.back();
		expect([ui.step, cancelled]).toEqual(['choose', ['c1', 'c2']]);
	});

	it('closing cancels an unused code, also one that is still being made', async () => {
		const shown = setup();
		shown.flow.start();
		await shown.flow.choose('phone');
		shown.flow.close();
		expect([shown.ui.open, shown.ui.link, shown.cancelled]).toEqual([false, null, ['c1']]);
		const slow = setup();
		slow.flow.start();
		const making = slow.flow.choose('phone');
		expect(slow.ui.busy).toBe(true);
		slow.flow.close();
		await making;
		expect([slow.ui.open, slow.ui.link, slow.cancelled]).toEqual([false, null, ['c1']]);
	});

	it('says so when a code cannot be cancelled', async () => {
		const { flow, toasts } = setup({ cancelNewDeviceLink: async () => Promise.reject(new Error('offline')) });
		flow.start();
		await flow.choose('phone');
		flow.close();
		await vi.advanceTimersByTimeAsync(0);
		expect(toasts).toEqual(['The code could not be cancelled and works until it expires: offline']);
	});

	it('a code that could not be made can be tried again', async () => {
		let fail = true;
		const { flow, ui } = setup({
			newDeviceLink: async () => {
				if (fail) throw new Error('no');
				return { url: 'u', code: 'c', expiresAt: Date.now() + 1000 };
			}
		});
		flow.start();
		await flow.choose('phone');
		expect([ui.error, ui.link, ui.busy]).toEqual(['Could not make a code: no', null, false]);
		fail = false;
		await flow.newCode();
		expect([ui.error, ui.link?.code]).toEqual([null, 'c']);
	});

	it('a code that ran out is taken away, and a new one can be made', async () => {
		const { flow, ui } = setup();
		flow.start();
		await flow.choose('phone');
		await vi.advanceTimersByTimeAsync(15 * 60_000);
		expect([ui.expired, ui.link]).toEqual([true, null]);
		await flow.newCode();
		expect([ui.expired, ui.link?.code]).toEqual([false, 'c2']);
	});

	it('moves to done when the new device is approved by itself, and cancels nothing', async () => {
		const { flow, ui, cancelled } = setup();
		flow.start();
		await flow.choose('phone');
		flow.seen([notice('s1')]);
		expect(ui.step).toBe('scan');
		flow.seen([notice('s1', true)]);
		expect([ui.step, ui.link]).toEqual(['done', null]);
		await vi.advanceTimersByTimeAsync(APPROVE_AFTER_MS);
		expect(ui.step).toBe('done');
		flow.close();
		expect(cancelled).toEqual([]);
	});

	it('asks to approve a new device that does not get approved by itself', async () => {
		const { flow, ui, cancelled } = setup();
		flow.start();
		await flow.choose('computer');
		await flow.next();
		flow.seen([notice('s1')]);
		await vi.advanceTimersByTimeAsync(APPROVE_AFTER_MS);
		expect([ui.step, ui.session, ui.link]).toEqual(['approve', 's1', null]);
		flow.seen([notice('s1', true)]);
		expect(ui.step).toBe('done');
		flow.close();
		expect(cancelled).toEqual([]);
	});

	it('takes no earlier sign-in, no other kind and none without a code for the new device', async () => {
		const { flow, ui } = setup();
		flow.start();
		flow.seen([notice('early', true)]);
		await flow.choose('computer');
		flow.seen([notice('early', true)]);
		await flow.next();
		flow.seen([notice('early', true), notice('admin', true, 'admin_link'), notice('web', true, 'browser')]);
		expect([ui.step, ui.session]).toEqual(['code', null]);
	});
});
