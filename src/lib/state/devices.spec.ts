// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Signed-out devices and the backup after a loss, in the app state.
import { describe, expect, it } from 'vitest';
import { MockBackend } from '../backend/mock';
import { UNKNOWN_DEVICE } from '../logic/signout';
import { AppState } from './app.svelte';

async function start() {
	const backend = new MockBackend({ latencyMs: 0, simulate: false });
	const app = new AppState(backend);
	await app.init();
	return { app, backend };
}

describe('signed-out devices and the backup in the app', () => {
	it('reminds of a backup that needs a new way until it is put off', async () => {
		const { app, backend } = await start();
		expect(app.devices.remind).toBe(false);
		backend.mockBackup({ needsNewWay: true });
		expect(app.devices.backup?.needsNewWay).toBe(true);
		expect(app.devices.remind).toBe(true);
		app.devices.dismissReminder();
		expect(app.devices.remind).toBe(false);
		// The banner in settings stays.
		expect(app.devices.backup?.needsNewWay).toBe(true);
	});

	it('lists the devices whose keys still count, by the names seen before', async () => {
		const { app, backend } = await start();
		await app.loadSessions();
		backend.mockOutcome({ key: 'pending' });
		const desktop = app.sessions[1];
		await backend.signOutDevice(desktop);
		await app.loadSessions();
		expect(app.devices.pendingDevices).toEqual([{ sessionId: desktop.sessionId, name: desktop.device }]);
		app.handleEvent({ type: 'signouts.pending', sessions: ['unseen'] });
		expect(app.devices.pendingDevices).toEqual([{ sessionId: 'unseen', name: UNKNOWN_DEVICE }]);
		app.handleEvent({ type: 'signouts.pending', sessions: [] });
		expect(app.devices.pendingDevices).toEqual([]);
	});

	it('shows the signed-out screen at once and adds who did it when that arrives', async () => {
		const { app } = await start();
		app.handleEvent({ type: 'session.ended', message: 'Ended.' });
		expect(app.devices.signedOutScreen).toBe(true);
		expect(app.devices.signedOut).toBeNull();
		app.handleEvent({ type: 'signed.out', by: { name: 'Phone', at: 1, reason: 'lost' } });
		expect(app.devices.signedOut?.name).toBe('Phone');
	});

	it('shows it at a start with a session that somebody else ended, not with one that ran out', async () => {
		const backend = new MockBackend({ latencyMs: 0, simulate: false });
		backend.getAuthStatus = async () => ({ authenticated: false, ended: 'Expired.' });
		const ran = new AppState(backend);
		await ran.init();
		expect(ran.devices.signedOutScreen).toBe(false);
		backend.getAuthStatus = async () => ({ authenticated: false, ended: 'Expired.', signedOut: { name: null, at: 1, reason: 'signed_out' } });
		const out = new AppState(backend);
		await out.init();
		expect(out.devices.signedOutScreen).toBe(true);
	});

	it('remembers that the backup may be open to a lost device until there is a new key', async () => {
		const { app, backend } = await start();
		await app.loadSessions();
		backend.mockOutcome({ key: 'revoked', backup: 'unchecked' });
		app.devices.signOut.ask(app.sessions[1]);
		await app.devices.signOut.lost(app.sessions);
		await app.devices.signOut.report();
		expect(app.devices.atRisk).toBe(true);
		backend.mockOutcome({ key: 'revoked' });
		await app.devices.replaceKey();
		expect(app.devices.atRisk).toBe(false);
		expect(app.devices.newWayUi.open).toBe(true);
	});
});
