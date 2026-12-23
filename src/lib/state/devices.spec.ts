// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Signed-out devices and the backup after a loss, in the app state.
import { afterEach, describe, expect, it, vi } from 'vitest';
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
	afterEach(() => vi.unstubAllGlobals());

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
		await app.devices.signOut.lost();
		await app.devices.signOut.report();
		expect(app.devices.atRisk).toBe(true);
		backend.mockOutcome({ key: 'revoked' });
		await app.devices.replaceKey();
		expect(app.devices.atRisk).toBe(false);
		expect(app.devices.newWayUi.open).toBe(true);
	});

	it('offers a new backup key only when the server can take keys away', async () => {
		const backend = new MockBackend({ latencyMs: 0, simulate: false });
		backend.mockRevocations(false);
		const app = new AppState(backend);
		await app.init();
		await app.loadSessions();
		expect(app.devices.revocations).toBe(false);
		backend.mockRevocations(true);
		await app.loadSessions();
		expect(app.devices.revocations).toBe(true);
	});

	it('offers a new backup after a fresh start while the old one may be open, until it is made', async () => {
		const { app, backend } = await start();
		app.devices.freshStarted();
		expect(app.devices.newWayUi.open).toBe(false);
		await app.loadSessions();
		await backend.createRecoveryCode();
		backend.mockOutcome({ key: 'unsupported', backup: 'known' });
		app.devices.signOut.ask(app.sessions[1]);
		await app.devices.signOut.lost();
		await app.devices.signOut.report();
		app.devices.signOut.cancel();
		app.devices.freshStarted();
		expect(app.devices.newWayUi).toMatchObject({ open: true, kind: 'remake' });
		await app.devices.newWay.remake();
		expect(app.devices.newWayUi.code).toBeTruthy();
		expect(app.devices.atRisk).toBe(false);
	});

	it('keeps offering a new backup after "Later", a failure and a reload, also at an old server', async () => {
		const kept = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => void kept.set(key, value),
			removeItem: (key: string) => void kept.delete(key)
		});
		const { app, backend } = await start();
		expect(app.devices.riskOffer).toBeNull();
		await app.loadSessions();
		await backend.createRecoveryCode();
		backend.mockRevocations(false);
		backend.mockOutcome({ key: 'unsupported', backup: 'known' });
		app.devices.signOut.ask(app.sessions[1]);
		await app.devices.signOut.lost();
		await app.devices.signOut.report();
		app.devices.signOut.cancel();
		app.devices.freshStarted();
		app.devices.newWay.later();
		await app.devices.checkRevocations();
		expect(app.devices.riskOffer).toBe('backup');

		const again = new AppState(backend);
		await again.init();
		await again.devices.checkRevocations();
		expect(again.devices.riskOffer).toBe('backup');
		again.devices.newWay.offerRemake();
		const remake = backend.remakeBackup.bind(backend);
		backend.remakeBackup = async () => {
			throw new Error('Offline.');
		};
		await again.devices.newWay.remake();
		again.devices.newWay.later();
		expect(again.devices.riskOffer).toBe('backup');
		backend.mockRevocations(true);
		await again.devices.checkRevocations();
		expect(again.devices.riskOffer).toBe('key');

		backend.remakeBackup = remake;
		again.devices.newWay.offerRemake();
		await again.devices.newWay.remake();
		expect(again.devices.newWayUi.code).toBeTruthy();
		expect(again.devices.riskOffer).toBeNull();
		again.devices.newWay.saved();
	});

	it('keeps the warning and asks for no new code after a loss from a device that is not approved', async () => {
		const { app, backend } = await start();
		await app.loadSessions();
		backend.mockOutcome({ key: 'not_approved', backup: 'known' });
		app.devices.signOut.ask(app.sessions[1]);
		await app.devices.signOut.lost();
		await app.devices.signOut.report();
		app.devices.signOut.cancel();
		expect(app.devices.newWayUi.open).toBe(false);
		// The device is approved, and the key of the lost one is taken away.
		app.handleEvent({ type: 'signouts.pending', sessions: [] });
		await app.loadSessions();
		expect(app.devices.riskOffer).toBe('key');
	});

	it('says nothing about a new key when there is no backup', async () => {
		const { app, backend } = await start();
		backend.replaceBackupKey = async () => 'none';
		expect(await app.devices.replaceKey()).toBe('There is no backup, so there is no key to change.');
	});

	it('forgets "Later" at a sign-out and at a new loss', async () => {
		const { app, backend } = await start();
		backend.mockBackup({ needsNewWay: true });
		app.devices.dismissReminder();
		app.devices.reset();
		backend.mockBackup({ needsNewWay: true });
		expect(app.devices.remind).toBe(true);
		app.devices.dismissReminder();
		await app.loadSessions();
		backend.mockOutcome({ key: 'revoked', backup: 'needs_new_way' });
		app.devices.signOut.ask(app.sessions[1]);
		await app.devices.signOut.lost();
		await app.devices.signOut.report();
		expect(app.devices.remind).toBe(true);
	});

	it('says after the own sign-out that the key still counts', async () => {
		const { app, backend } = await start();
		backend.mockOutcome({ key: 'pending' });
		await app.logout();
		expect(app.error).toBe("Signed out, but this device's key still counts.");
	});
});
