// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { backupAfterLoss, initialSignOut, keyText, PENDING_TEXT, reportLabel, SignOutFlow, UNKNOWN_DEVICE } from './signout';

async function setup() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const ui = initialSignOut();
	let reloads = 0;
	const flow = new SignOutFlow(backend, ui, async () => void reloads++);
	const sessions = await backend.listSessions();
	const [, desktop, phone] = sessions;
	return { backend, ui, flow, sessions, desktop, phone, reloads: () => reloads };
}

describe('signing out another device', () => {
	it('asks whether the user still has it, and cancel changes nothing', async () => {
		const { ui, flow, desktop, backend } = await setup();
		flow.ask(desktop);
		expect(ui.step).toBe('ask');
		flow.cancel();
		expect(ui.step).toBe('closed');
		expect((await backend.listSessions()).length).toBe(3);
	});

	it('just signs it out when the user has it', async () => {
		const { ui, flow, desktop, backend, reloads } = await setup();
		flow.ask(desktop);
		expect(await flow.justSignOut()).toBe('Signed out.');
		expect(ui.step).toBe('closed');
		expect((await backend.listSessions()).some((s) => s.id === desktop.id)).toBe(false);
		expect(reloads()).toBe(1);
	});

	it('asks about what was approved through a lost device, with nothing ticked', async () => {
		const { ui, flow, desktop, phone, sessions } = await setup();
		flow.ask(desktop);
		await flow.lost(sessions);
		expect(ui.step).toBe('yours');
		expect(ui.yours.map((y) => y.name)).toEqual([phone.device, UNKNOWN_DEVICE]);
		expect(Object.values(ui.keep).some(Boolean)).toBe(false);
	});

	it('reports it lost with the ticked ones kept', async () => {
		const { ui, flow, desktop, phone, sessions, backend } = await setup();
		flow.ask(desktop);
		await flow.lost(sessions);
		ui.keep[phone.sessionId!] = true;
		await flow.report();
		expect(ui.step).toBe('result');
		expect(ui.report?.sessions).toContain(desktop.sessionId);
		expect(ui.report?.sessions).not.toContain(phone.sessionId);
		expect((await backend.listSessions()).some((s) => s.id === phone.id)).toBe(true);
	});

	it('shows the result only when it can be closed, also if the list cannot be read', async () => {
		const backend = new MockBackend({ latencyMs: 0, simulate: false });
		const ui = initialSignOut();
		const during: string[] = [];
		const flow = new SignOutFlow(backend, ui, async () => {
			during.push(ui.step);
			throw new Error('offline');
		});
		const sessions = await backend.listSessions();
		flow.ask(sessions[2]);
		await flow.lost(sessions);
		expect(during).toEqual(['ask']);
		expect(ui).toMatchObject({ step: 'result', busy: false, error: null });
	});

	it('skips the question when nothing was approved through it', async () => {
		const { ui, flow, phone, sessions } = await setup();
		flow.ask(phone);
		await flow.lost(sessions);
		expect(ui.step).toBe('result');
	});

	it('keeps the step and the ticks when the confirmation is not completed', async () => {
		const { ui, flow, desktop, phone, sessions, backend } = await setup();
		flow.ask(desktop);
		await flow.lost(sessions);
		ui.keep[phone.sessionId!] = true;
		backend.reportLost = async () => {
			throw new Error('The confirmation was not completed.');
		};
		await flow.report();
		expect(ui.step).toBe('yours');
		expect(ui.keep[phone.sessionId!]).toBe(true);
		expect(ui.error).toBe('The confirmation was not completed.');
		expect(ui.busy).toBe(false);
	});
});

describe('what the sign-out tells', () => {
	it('says when the key still counts', () => {
		expect(keyText('revoked', false)).toBe('');
		expect(keyText('no_key', true)).toBe('');
		expect(keyText('unsupported', true)).toBe(
			"Your server cannot take away this device's key yet. Start fresh to be safe."
		);
		expect(keyText('pending', false)).toBe(PENDING_TEXT);
		expect(keyText('not_approved', false)).toContain('approved');
		expect(keyText('unsupported', false)).not.toContain('Start fresh');
	});

	it('offers a new backup key only where it helps', () => {
		expect(backupAfterLoss({ key: 'pending', sessions: [], backup: 'known' })).toEqual({
			text: 'Your backup may still be open to the lost device.',
			offerNewKey: true
		});
		expect(backupAfterLoss({ key: 'unsupported', sessions: [], backup: 'known' }).offerNewKey).toBe(false);
		expect(backupAfterLoss({ key: 'revoked', sessions: [], backup: 'unchecked' }).offerNewKey).toBe(true);
		expect(backupAfterLoss({ key: 'revoked', sessions: [], backup: 'none' }).text).toBe('');
	});
});

describe('the button under "Are these yours?"', () => {
	const yours = ['a', 'b', 'c'].map((sessionId) => ({ sessionId, name: sessionId, approvedAt: 0 }));

	it('says what it signs out', () => {
		expect(reportLabel(yours, { a: true, b: true, c: true })).toBe('Sign out the lost device');
		expect(reportLabel(yours, { a: true, b: true })).toBe('Sign out the lost and the unticked device');
		expect(reportLabel(yours, { a: false })).toBe('Sign out the lost device and 3 unticked ones');
	});
});
