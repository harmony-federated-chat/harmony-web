// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { initialNewWay, NewWayFlow, oldBackupText, signedOutText } from './newway';

async function setup() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	await backend.createRecoveryCode();
	backend.mockBackup({ needsNewWay: true });
	const ui = initialNewWay();
	return { backend, ui, flow: new NewWayFlow(backend, ui) };
}

describe('the new way into the backup', () => {
	it('cannot be closed until the new code is said to be saved', async () => {
		const { ui, flow, backend } = await setup();
		flow.open();
		await flow.makeCode();
		expect(ui.code).toBeTruthy();
		expect((await backend.backupStatus()).needsNewWay).toBe(false);
		flow.later();
		expect(ui.open).toBe(true);
		flow.saved();
		expect(ui).toMatchObject({ open: false, code: null });
	});

	it('closes after a passkey, and with "Later" without changing anything', async () => {
		const { ui, flow, backend } = await setup();
		flow.open();
		flow.later();
		expect(ui.open).toBe(false);
		expect((await backend.backupStatus()).needsNewWay).toBe(true);
		flow.open();
		await flow.usePasskey();
		expect(ui.open).toBe(false);
		expect((await backend.backupStatus()).needsNewWay).toBe(false);
	});

	it('shows why it failed and stays', async () => {
		const { ui, flow, backend } = await setup();
		backend.mockBackup({ waitsForKey: true });
		flow.open();
		await flow.makeCode();
		expect(ui.open).toBe(true);
		expect(ui.error).toContain('has not reached this device');
	});
});

describe('a code being made or shown', () => {
	it('is not thrown away by opening the step again', async () => {
		const { ui, flow } = await setup();
		flow.open();
		const making = flow.makeCode();
		flow.open();
		expect(ui.busy).toBe(true);
		await making;
		const code = ui.code;
		flow.open();
		flow.offerRemake();
		void flow.makeInSettings();
		expect(ui).toMatchObject({ open: true, code });
	});

	it('is made for the settings in the same dialog', async () => {
		const { ui, flow } = await setup();
		const making = flow.makeInSettings();
		expect(ui).toMatchObject({ open: true, kind: 'settings', busy: true });
		flow.later();
		expect(ui.open).toBe(true);
		await making;
		expect(ui.code).toBeTruthy();
	});
});

describe('a new backup after a fresh start', () => {
	it('is made only when asked for, and says when it is done', async () => {
		const { ui, backend } = await setup();
		let done = 0;
		const flow = new NewWayFlow(backend, ui, () => void done++);
		flow.offerRemake();
		expect(ui).toMatchObject({ open: true, kind: 'remake', code: null });
		flow.later();
		expect(ui.open).toBe(false);
		flow.offerRemake();
		await flow.remake();
		expect(ui.code).toBeTruthy();
		expect(done).toBe(1);
		expect((await backend.backupStatus()).old).toEqual([]);
	});

	it('stays and can be tried again when it fails', async () => {
		const { ui, backend } = await setup();
		let done = 0;
		const flow = new NewWayFlow(backend, ui, () => void done++);
		backend.remakeBackup = async () => {
			throw new Error('The confirmation was cancelled.');
		};
		flow.offerRemake();
		await flow.remake();
		expect(ui).toMatchObject({ open: true, busy: false, error: 'The confirmation was cancelled.' });
		expect(done).toBe(0);
	});
});

describe('texts', () => {
	it('says who signed the device out', () => {
		const at = new Date(2026, 11, 22, 12).getTime();
		expect(signedOutText({ name: 'Phone', at, reason: 'lost' }, 'en-GB')).toBe(
			`This device was signed out by Phone on 22 December. If that wasn't you, sign in again and choose "Continue without old messages".`
		);
		expect(signedOutText({ name: null, at, reason: 'signed_out' }, 'en-GB')).toContain('by another of your devices on');
	});

	it('says what is in an old backup and when it goes', () => {
		const o = {
			id: 'v', frozenAt: new Date(2026, 11, 22).getTime(), records: 1, hasRecoveryCode: true, hasPasskey: true,
			finished: false, goesAt: null, read: null
		};
		expect(oldBackupText(o, 'en-GB')).toEqual([
			'Messages from before 22 December 2026 (1 key).',
			'Opens with your old recovery code or passkey.',
			'This device cannot read it yet. Open it with your old recovery code or passkey.'
		]);
		expect(oldBackupText({ ...o, records: 3, hasPasskey: false, read: 'read', finished: true, goesAt: new Date(2027, 0, 21).getTime() }, 'en-GB')).toEqual([
			'Messages from before 22 December 2026 (3 keys).',
			'Opens with your old recovery code.',
			'This device has read all of it.',
			'The old backup is deleted on 21 January 2027.'
		]);
	});
});
