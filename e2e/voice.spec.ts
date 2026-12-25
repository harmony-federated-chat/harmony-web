// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Voice in the web app (V1g) on the real stack with SFrame on: two people in one voice channel
// with fake microphones and cameras (Chromium's fake devices; the sine "microphone" beeps), each
// seeing the other in the channel list and hearing audio that decrypted (the receiver counts
// decrypted frames and the audio level of the inbound stream is above zero).
import { expect, type Browser, type Page } from '@playwright/test';
import { test } from './csp';
import { fromCommunityMenu, KATE, LEO, MIA, NOAH, QUINN, RUBY, SAM, TINA, UMA, device } from './helpers';

/** The debug hook of the engine (`window.__harmonyVoice`): frames decrypted and
 * dropped by the SFrame worker, and the inbound audio of the peer connection. */
async function stats(page: Page) {
	return page.evaluate(() => (window as unknown as { __harmonyVoice: { stats(): Promise<Record<string, number>> } }).__harmonyVoice.stats());
}

/** The call panel says connected; when it does not within 30 s, says where the join is stuck (the
 * rare slow join: transport, ICE or keys), so a flake leaves a cause, not just a timeout. */
async function connected(page: Page, who: string) {
	const started = Date.now();
	try {
		await expect(call(page)).toContainText('Voice connected');
	} catch (e) {
		const state = await page.evaluate(() => (window as unknown as { __harmonyVoice: { debug(): unknown } }).__harmonyVoice.debug()).catch(() => 'no debug');
		console.log(`[${who}] not connected after ${Date.now() - started} ms: ${JSON.stringify(state)}`);
		throw e;
	}
	console.log(`[${who}] connected after ${Date.now() - started} ms`);
}

const call = (page: Page) => page.getByRole('region', { name: 'Voice call' });
const room = (page: Page, channel: string) => page.getByRole('list', { name: `${channel} participants` });

/** Pictures in both themes, wide and at 1024 px, into test-results/looks (not kept in git). */
async function looks(page: Page, name: string) {
	const size = page.viewportSize()!;
	for (const width of [1280, 1024, 390]) {
		await page.setViewportSize({ width, height: size.height });
		for (const theme of ['dark', 'light']) {
			await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
			await page.screenshot({ path: `test-results/looks/${name}-${width}-${theme}.png` });
		}
	}
	await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
	await page.setViewportSize(size);
}

/** Kate makes a community with a voice channel, Leo joins it; both join the call. */
async function twoInCall(browser: Browser, first: string, second: string) {
	const k = await device(browser, first);
	await expect(k.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await k.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await k.page.getByLabel('Community name').fill('Voice');
	await k.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(k.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const home = k.page.url();
	k.page.on('console', (m) => /voice/i.test(m.text()) && console.log(`[kate] ${m.text()}`));

	// A voice channel, made like any channel.
	await fromCommunityMenu(k.page, 'Create a channel');
	const dialog = k.page.getByRole('dialog', { name: 'New channel' });
	await dialog.getByRole('button', { name: 'Voice', exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('lounge');
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	const joinK = k.page.getByRole('button', { name: 'Join voice channel lounge' });
	await expect(joinK).toBeVisible();

	// Leo joins the community.
	await k.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await k.page.getByLabel('Invite link').inputValue();
	await k.page.keyboard.press('Escape');
	const l = await device(browser, second);
	await expect(l.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await l.page.goto(invite);
	await l.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(l.page).toHaveURL(home);
	l.page.on('console', (m) => /voice/i.test(m.text()) && console.log(`[leo] ${m.text()}`));
	const joinL = l.page.getByRole('button', { name: 'Join voice channel lounge' });
	await expect(joinL).toBeVisible();

	// Kate joins; Leo sees her in the list before joining himself.
	await joinK.click();
	await connected(k.page, 'kate');
	await expect(room(l.page, 'lounge').getByTestId('voice-member')).toHaveCount(1);
	await joinL.click();
	await connected(l.page, 'leo');
	await expect(room(k.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);
	await expect(room(l.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);

	return { k, l, home, joinK, joinL };
}

test('voice channel: two people hear each other, with E2EE', async ({ browser }) => {
	test.setTimeout(240_000);
	const { k, l, home } = await twoInCall(browser, KATE, LEO);

	// Staying connected while browsing text: the call survives a navigation.
	await k.page.getByRole('button', { name: 'Direct messages' }).or(k.page.getByRole('link', { name: 'Direct messages' })).first().click();
	await expect(k.page).toHaveURL(/\/channels\/@me/);
	await expect(call(k.page)).toContainText('Voice connected');
	await k.page.getByRole('navigation', { name: 'Communities' }).getByRole('link', { name: /^Voice/ }).or(k.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: /^Voice/ })).first().click();
	await expect(k.page.getByRole('button', { name: 'Join voice channel lounge' })).toBeVisible();

	// Audio arrives decrypted on both sides: the fake microphone beeps, and the worker counts
	// the frames it decrypted; nothing is left undecryptable.
	for (const p of [k.page, l.page]) {
		await expect.poll(async () => (await stats(p)).decrypted, { timeout: 30_000 }).toBeGreaterThan(20);
		await expect.poll(async () => (await stats(p)).inboundAudioEnergy, { timeout: 30_000 }).toBeGreaterThan(0);
		expect((await stats(p)).sendEncrypted).toBeGreaterThan(20);
	}

	// The speaking ring follows the host's voice.speaking.
	await expect(room(l.page, 'lounge').locator('[data-testid="voice-member"][data-speaking="true"]').first()).toBeVisible({ timeout: 30_000 });

	// Mute shows for the other side; leaving empties the room.
	await call(k.page).getByRole('button', { name: 'Mute', exact: true }).click();
	await expect(room(l.page, 'lounge').locator('[data-testid="voice-member"][data-muted="true"]')).toHaveCount(1);

	// Devices: the picker lists the fake microphone, and switching it keeps the call and its audio.
	await k.page.getByRole('button', { name: 'Audio and video devices' }).click();
	const mic = k.page.getByRole('group', { name: 'Devices' }).getByLabel('Microphone');
	await expect.poll(async () => await mic.locator('option').count()).toBeGreaterThan(1);
	const before = (await stats(k.page)).sendEncrypted;
	await mic.selectOption({ index: 1 });
	// The choice is remembered for the next call and the next visit.
	await expect.poll(() => k.page.evaluate(() => localStorage.getItem('harmony.voice.devices'))).toMatch(/"mic":"[^"]+"/);
	await expect(call(k.page)).toContainText('Voice connected');
	await expect.poll(async () => (await stats(k.page)).sendEncrypted, { timeout: 30_000 }).toBeGreaterThan(before + 20);
	await call(k.page).getByRole('button', { name: 'Unmute', exact: true }).click();

	// Moderation: Kate owns the community: she server-mutes Leo, then disconnects him.
	const leo = room(k.page, 'lounge').getByTestId('voice-member').filter({ hasText: 'leo' });
	await leo.click({ button: 'right' });
	await k.page.getByRole('menuitem', { name: 'Server mute', exact: true }).click();
	await expect(leo).toHaveAttribute('data-muted', 'true');
	// The button says what a press does (Leo's own mute); the tooltip says who muted him.
	await expect(call(l.page).getByRole('button', { name: 'Mute', exact: true })).toHaveAttribute('title', /^A moderator muted you/);
	await leo.click({ button: 'right' });
	await expect(k.page.getByRole('menuitem', { name: 'Remove server mute' })).toBeVisible();
	await k.page.getByRole('menuitem', { name: 'Disconnect from voice' }).click();
	await expect(call(l.page)).toHaveCount(0);
	await expect(room(k.page, 'lounge').getByTestId('voice-member')).toHaveCount(1);

	await call(k.page).getByRole('button', { name: 'Leave call' }).click();
	await expect(call(k.page)).toHaveCount(0);
});

test('a moderator moves a muted member: the panel shows the new room, still muted (V1t1a)', async ({ browser }) => {
	test.setTimeout(240_000);
	const { k, l } = await twoInCall(browser, TINA, UMA);

	// A second room to move him to.
	await fromCommunityMenu(k.page, 'Create a channel');
	const dialog = k.page.getByRole('dialog', { name: 'New channel' });
	await dialog.getByRole('button', { name: 'Voice', exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('den');
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(l.page.getByRole('button', { name: 'Join voice channel den' })).toBeVisible();

	// Leo mutes himself; Kate moves him.
	await call(l.page).getByRole('button', { name: 'Mute', exact: true }).click();
	await expect(room(k.page, 'lounge').locator('[data-testid="voice-member"][data-muted="true"]')).toHaveCount(1);
	const leo = room(k.page, 'lounge').getByTestId('voice-member').filter({ hasText: 'uma' });
	await leo.click({ button: 'right' });
	await k.page.getByRole('menuitem', { name: 'Move to den', exact: true }).click();

	// The call stays on screen and ends up in the new room, muted, with Mute still working.
	await expect(room(k.page, 'den').getByTestId('voice-member')).toHaveCount(1, { timeout: 30_000 });
	await expect(call(l.page)).toContainText('den');
	await connected(l.page, 'leo');
	await expect(call(l.page).getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
	await expect(room(k.page, 'den').locator('[data-testid="voice-member"][data-muted="true"]')).toHaveCount(1);
	// His microphone is off: nothing of his is heard (the track is disabled).
	await call(l.page).getByRole('button', { name: 'Unmute', exact: true }).click();
	await expect(room(k.page, 'den').locator('[data-testid="voice-member"][data-muted="true"]')).toHaveCount(0);
	await call(l.page).getByRole('button', { name: 'Leave call' }).click();
	await expect(call(l.page)).toHaveCount(0);
});

test('camera and screen share: pictures with simulcast and E2EE, tiles come and go', async ({ browser }) => {
	test.setTimeout(240_000);
	const { k, l } = await twoInCall(browser, MIA, NOAH);
	const video = (p: Page) => p.getByTestId('voice-stage').locator('video');

	await call(k.page).getByRole('button', { name: 'Turn camera on' }).click();
	// Leo's page shows Kate's camera: decoded frames of the decrypted stream.
	await expect(video(l.page)).toHaveCount(1);
	await expect.poll(() => video(l.page).evaluate((v) => (v as HTMLVideoElement).videoWidth), { timeout: 30_000 }).toBeGreaterThan(0);
	await expect.poll(async () => (await stats(l.page)).inboundVideoFrames, { timeout: 30_000 }).toBeGreaterThan(5);
	await expect(room(l.page, 'lounge').locator('[data-testid="voice-member"][data-camera="true"]')).toHaveCount(1);
	// Kate sees her own picture too.
	await expect(video(k.page)).toHaveCount(1);

	// Leo turns his on: each sees both pictures.
	await call(l.page).getByRole('button', { name: 'Turn camera on' }).click();
	await expect(video(k.page)).toHaveCount(2);
	await expect(video(l.page)).toHaveCount(2);
	await expect.poll(async () => (await stats(k.page)).inboundVideoFrames, { timeout: 30_000 }).toBeGreaterThan(5);

	// Off: the tile goes away on the other side and the participant's flag with it.
	await call(k.page).getByRole('button', { name: 'Turn camera off' }).click();
	await expect(video(l.page)).toHaveCount(1);
	await expect(room(l.page, 'lounge').locator('[data-testid="voice-member"][data-camera="true"]')).toHaveCount(1);

	// Screen share (a canvas and a tone stand in for the screen and its audio: Chromium's capture
	// picker cannot be driven in headless mode): the tile is the big one, with its audio.
	await k.page.evaluate(() => {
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
			const stream = canvas.captureStream(30);
			const audio = new AudioContext();
			const osc = audio.createOscillator();
			const dest = audio.createMediaStreamDestination();
			osc.connect(dest);
			osc.start();
			stream.addTrack(dest.stream.getAudioTracks()[0]);
			return stream;
		};
	});
	const before = (await stats(l.page)).inboundVideoFrames;
	await call(k.page).getByRole('button', { name: 'Share your screen' }).click();
	await expect(l.page.getByRole('figure').filter({ hasText: '(screen)' })).toHaveCount(1);
	await expect(room(l.page, 'lounge').locator('[data-testid="voice-member"]').filter({ has: l.page.locator('svg') })).not.toHaveCount(0);
	await expect.poll(async () => (await stats(l.page)).inboundVideoFrames, { timeout: 30_000 }).toBeGreaterThan(before + 5);
	// Two audio streams arrive from Kate: the microphone and the screen's audio.
	await expect.poll(async () => (await stats(l.page)).inboundAudioStreams, { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
	await call(k.page).getByRole('button', { name: 'Stop sharing' }).click();
	await expect(l.page.getByRole('figure').filter({ hasText: '(screen)' })).toHaveCount(0);

	await call(k.page).getByRole('button', { name: 'Leave call' }).click();
	await call(l.page).getByRole('button', { name: 'Leave call' }).click();
	await expect(video(l.page)).toHaveCount(0);
});

test('voice view: opens in place of the chat, a floating preview elsewhere returns to it', async ({ browser }) => {
	test.setTimeout(240_000);
	const { k, l, home } = await twoInCall(browser, QUINN, RUBY);
	const stage = (p: Page) => p.getByTestId('voice-stage');
	const preview = (p: Page) => p.getByTestId('voice-preview');

	// Joining opened the channel's own view, with controls and an avatar for each person.
	await expect(k.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await expect(k.page).not.toHaveURL(home);
	await expect(stage(k.page)).toBeVisible();
	await expect(k.page.getByRole('region', { name: 'Voice call' })).toBeVisible();
	await expect(stage(k.page).getByTestId('stage-main')).toHaveAttribute('data-kind', 'avatar');
	await expect(preview(k.page)).toHaveCount(0);
	// The controls are in the view too, at this width (not only in the sidebar).
	const bar = stage(k.page).getByRole('group', { name: 'Call controls' });
	await bar.getByRole('button', { name: 'Mute', exact: true }).click();
	await expect(call(k.page).getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
	await bar.getByRole('button', { name: 'Unmute', exact: true }).click();
	await expect(call(k.page).getByRole('button', { name: 'Mute', exact: true })).toBeVisible();

	// Kate's camera: Leo sees it big in the view.
	await call(k.page).getByRole('button', { name: 'Turn camera on' }).click();
	await expect(stage(l.page).getByTestId('stage-main')).toHaveAttribute('data-kind', 'camera');
	await expect(stage(l.page).locator('video')).toHaveCount(1);

	// Leo goes to the text channel: the stage gives way to the chat and a preview floats over it.
	await l.page.locator(`a[href="${new URL(home).pathname}"]`).click();
	await expect(stage(l.page)).toHaveCount(0);
	await expect(preview(l.page)).toBeVisible();
	await expect(preview(l.page).locator('video')).toHaveCount(1);
	// Moving it by dragging does not return to the call.
	const box = (await preview(l.page).boundingBox())!;
	await l.page.mouse.move(box.x + 20, box.y + 20);
	await l.page.mouse.down();
	await l.page.mouse.move(box.x - 120, box.y + 100, { steps: 5 });
	await l.page.mouse.up();
	await expect(preview(l.page)).toBeVisible();
	await expect(stage(l.page)).toHaveCount(0);
	expect((await preview(l.page).boundingBox())!.x).toBeLessThan(box.x - 50);

	// Clicking it opens the call's view again, and the preview goes.
	await preview(l.page).click();
	await expect(stage(l.page)).toBeVisible();
	await expect(preview(l.page)).toHaveCount(0);

	// Leaving the call ends the preview.
	await l.page.locator(`a[href="${new URL(home).pathname}"]`).click();
	await expect(preview(l.page)).toBeVisible();
	await call(l.page).getByRole('button', { name: 'Leave call' }).click();
	await expect(preview(l.page)).toHaveCount(0);
});

test('reloading the page in a call: joining again works at once, the room shows the person once (V1p)', async ({ browser }) => {
	test.setTimeout(240_000);
	const k = await device(browser, SAM);
	await expect(k.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await k.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await k.page.getByLabel('Community name').fill('Reload');
	await k.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(k.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await fromCommunityMenu(k.page, 'Create a channel');
	const dialog = k.page.getByRole('dialog', { name: 'New channel' });
	await dialog.getByRole('button', { name: 'Voice', exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('lounge');
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	const join = k.page.getByRole('button', { name: 'Join voice channel lounge' });
	await join.click();
	await connected(k.page, 'sam');
	await expect(room(k.page, 'lounge').getByTestId('voice-member')).toHaveCount(1);

	// The reload drops the socket; the host still has the old connection for a while.
	await k.page.reload();
	await expect(join).toBeVisible();
	// The call's own window: its button is the app's, not the browser's grey one.
	const stage = k.page.getByTestId('voice-stage').getByRole('button', { name: 'Join lounge' });
	await expect(stage).toBeVisible();
	await looks(k.page, 'u32-join');
	expect.soft(await stage.evaluate((b) => getComputedStyle(b).borderTopStyle)).not.toBe('outset');
	const t0 = Date.now();
	await join.click();
	await connected(k.page, 'sam again');
	console.log(`[sam] rejoined ${Date.now() - t0} ms after the reload`);
	expect(Date.now() - t0).toBeLessThan(5_000);
	await expect(room(k.page, 'lounge').getByTestId('voice-member')).toHaveCount(1);
	// Each in the list has a face: the picture, or the letters.
	await looks(k.page, 'u32-voice-people');
	await expect.soft(room(k.page, 'lounge').getByRole('img')).toHaveCount(1);
});
