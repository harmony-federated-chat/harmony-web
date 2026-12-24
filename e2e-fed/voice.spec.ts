// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Voice in the web app across two servers (V1l): a user of server b is in a voice channel of a
// community that server a hosts, with SFrame on, TURN credentials from a, and the real SFU of a.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { bothHear, call, community, connected, gatewayStats, iceServers, killGateways, localCandidates, room, stats, turnPort, video } from './helpers';

test('a user of b joins a voice channel of a community on a: audio, camera and screen share, TURN from a', async ({ browser }) => {
	test.setTimeout(300_000);
	const { k, l, joinK, joinL } = await community(browser, 'bert', 'alma', {});
	// bert (home b) hosts nothing: the community lives on a. Both join.
	await joinK.click();
	await connected(k.page, 'bert (b)');
	await joinL.click();
	await connected(l.page, 'alma (a)');
	await expect(room(k.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);
	await expect(room(l.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);

	// The foreign member got the room's TURN credentials from a (its coturn), not from his home.
	// (b's own TURN settings name `localhost` and another secret, see scripts/e2e-fed.sh.)
	const servers = await iceServers(k.page);
	const urls = servers.flatMap((s) => ([] as string[]).concat(s.urls));
	expect(urls.some((u) => u.startsWith(`turn:127.0.0.1:${turnPort}`)), JSON.stringify(urls)).toBe(true);
	expect(urls.some((u) => u.includes('localhost')), JSON.stringify(urls)).toBe(false);
	expect(servers.some((s) => s.username && s.credential)).toBe(true);

	// Audio both ways, decrypted.
	await bothHear(k.page, l.page);

	// Cameras both ways.
	await call(k.page).getByRole('button', { name: 'Turn camera on' }).click();
	await expect(video(l.page)).toHaveCount(1);
	await expect.poll(() => video(l.page).evaluate((v) => (v as HTMLVideoElement).videoWidth), { timeout: 30_000 }).toBeGreaterThan(0);
	await call(l.page).getByRole('button', { name: 'Turn camera on' }).click();
	await expect(video(k.page)).toHaveCount(2);
	await expect.poll(async () => (await stats(k.page)).inboundVideoFrames, { timeout: 30_000 }).toBeGreaterThan(5);
	await call(k.page).getByRole('button', { name: 'Turn camera off' }).click();
	await call(l.page).getByRole('button', { name: 'Turn camera off' }).click();

	// Screen share of the foreign member (a canvas stands in for the screen).
	await fakeScreen(k.page);
	const before = (await stats(l.page)).inboundVideoFrames;
	await call(k.page).getByRole('button', { name: 'Share your screen' }).click();
	await expect(l.page.getByRole('figure').filter({ hasText: '(screen)' })).toHaveCount(1);
	await expect.poll(async () => (await stats(l.page)).inboundVideoFrames, { timeout: 30_000 }).toBeGreaterThan(before + 5);
	await call(k.page).getByRole('button', { name: 'Stop sharing' }).click();
	await expect(l.page.getByRole('figure').filter({ hasText: '(screen)' })).toHaveCount(0);

	await call(k.page).getByRole('button', { name: 'Leave call' }).click();
	await call(l.page).getByRole('button', { name: 'Leave call' }).click();
	await expect(call(k.page)).toHaveCount(0);
});

/** A canvas and a tone stand in for the screen (Chromium's capture picker cannot be driven). */
async function fakeScreen(page: Page) {
	await page.evaluate(() => {
		navigator.mediaDevices.getDisplayMedia = async () => {
			const canvas = document.createElement('canvas');
			canvas.width = 1280;
			canvas.height = 720;
			const g = canvas.getContext('2d')!;
			let n = 0;
			setInterval(() => {
				g.fillStyle = `hsl(${(n += 7) % 360} 80% 50%)`;
				g.fillRect(0, 0, canvas.width, canvas.height);
			}, 33);
			return canvas.captureStream(30);
		};
	});
}

test('cutting the gateway sockets mid-call: the call goes on and the app resumes', async ({ browser }) => {
	test.setTimeout(300_000);
	const { k, l, joinK, joinL } = await community(browser, 'bo', 'ake', {});
	await joinK.click();
	await connected(k.page, 'bo (b)');
	await joinL.click();
	await connected(l.page, 'ake (a)');
	await expect(room(l.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);
	await bothHear(k.page, l.page);

	// Both sides lose every gateway socket: the media goes on (it does not use them), and each client
	// resumes: events of the room arrive again (the other side's mute shows) and the call is intact.
	for (const [who, side, other] of [['foreign (b)', k, l], ['host (a)', l, k]] as const) {
		const before = (await stats(side.page)).decrypted;
		const was = gatewayStats(side.context);
		await killGateways(side.context);
		// The app opens new gateway sockets and resumes its sessions (it does not identify afresh).
		await expect.poll(() => gatewayStats(side.context).resumes, { message: `${who} resumes`, timeout: 60_000 }).toBeGreaterThan(was.resumes);
		expect(gatewayStats(side.context).sockets).toBeGreaterThan(was.sockets);
		expect(gatewayStats(side.context).identifies).toBe(was.identifies);
		await expect.poll(async () => (await stats(side.page)).decrypted, { timeout: 30_000 }).toBeGreaterThan(before + 20);
		await expect(call(side.page), who).toContainText('Voice connected');
		const mute = call(other.page).getByRole('button', { name: 'Mute', exact: true });
		await mute.click();
		await expect(room(side.page, 'lounge').locator('[data-testid="voice-member"][data-muted="true"]'), `${who} sees the mute after the resume`).toHaveCount(1, { timeout: 60_000 });
		await call(other.page).getByRole('button', { name: 'Unmute', exact: true }).click();
		await expect(room(side.page, 'lounge').locator('[data-testid="voice-member"][data-muted="true"]')).toHaveCount(0, { timeout: 60_000 });
		await expect(room(other.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);
	}
	await call(k.page).getByRole('button', { name: 'Leave call' }).click();
	await call(l.page).getByRole('button', { name: 'Leave call' }).click();
	await expect(room(l.page, 'lounge').getByTestId('voice-member')).toHaveCount(0);
});

for (const [name, hook, protocol] of [
	['relay only over UDP: the media goes through the coturn over UDP', { relay: true }, 'udp'],
	['relay only over TCP (UDP blocked, the TCP-only TURN URLs): the media goes through the coturn over TCP', { relay: true, tcp: true }, 'tcp']
] as const) {
	test(`TURN: ${name}`, async ({ browser }) => {
		test.setTimeout(300_000);
		const { k, l, joinK, joinL } = await community(browser, protocol === 'udp' ? 'bjorn' : 'bea', protocol === 'udp' ? 'aino' : 'asta', hook);
		await joinK.click();
		await connected(k.page, 'foreign');
		await joinL.click();
		await connected(l.page, 'host');
		for (const p of [k.page, l.page]) {
			const local = await localCandidates(p);
			expect(local.length).toBeGreaterThan(0);
			// A relayed pair may be reported as prflx (with the relay protocol set); host and srflx never are.
			expect(local.every((c) => !!c.relayProtocol), JSON.stringify(local)).toBe(true);
			expect(local.some((c) => c.relayProtocol === protocol)).toBe(true);
			if (protocol === 'tcp') expect(local.every((c) => c.relayProtocol === 'tcp')).toBe(true);
		}
		await bothHear(k.page, l.page);
		await call(k.page).getByRole('button', { name: 'Turn camera on' }).click();
		await expect(video(l.page)).toHaveCount(1);
		await expect.poll(async () => (await stats(l.page)).inboundVideoFrames, { timeout: 30_000 }).toBeGreaterThan(5);
		await call(k.page).getByRole('button', { name: 'Leave call' }).click();
		await call(l.page).getByRole('button', { name: 'Leave call' }).click();
	});
}
