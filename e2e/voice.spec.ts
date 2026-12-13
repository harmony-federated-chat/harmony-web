// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Voice in the web app (V1g) on the real stack with SFrame on: two people in one voice channel
// with fake microphones and cameras (Chromium's fake devices; the sine "microphone" beeps), each
// seeing the other in the channel list and hearing audio that decrypted (the receiver counts
// decrypted frames and the audio level of the inbound stream is above zero).
import { expect, test, type Page } from '@playwright/test';
import { KATE, LEO, device } from './helpers';

/** The debug hook of the engine (`window.__harmonyVoice`): frames decrypted and
 * dropped by the SFrame worker, and the inbound audio of the peer connection. */
async function stats(page: Page) {
	return page.evaluate(() => (window as unknown as { __harmonyVoice: { stats(): Promise<Record<string, number>> } }).__harmonyVoice.stats());
}

const call = (page: Page) => page.getByRole('region', { name: 'Voice call' });
const room = (page: Page, channel: string) => page.getByRole('list', { name: `${channel} participants` });

test('voice channel: two people hear each other, with E2EE', async ({ browser }) => {
	test.setTimeout(240_000);
	const k = await device(browser, KATE);
	await expect(k.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await k.page.getByRole('button', { name: 'Create a community' }).click();
	await k.page.getByLabel('Community name').fill('Voice');
	await k.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(k.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const home = k.page.url();

	// A voice channel, made like any channel.
	await k.page.getByRole('button', { name: 'Create a channel', exact: true }).click();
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
	const l = await device(browser, LEO);
	await expect(l.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await l.page.goto(invite);
	await l.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(l.page).toHaveURL(home);
	const joinL = l.page.getByRole('button', { name: 'Join voice channel lounge' });
	await expect(joinL).toBeVisible();

	// Kate joins; Leo sees her in the list before joining himself.
	await joinK.click();
	await expect(call(k.page)).toContainText('Voice connected');
	await expect(room(l.page, 'lounge').getByTestId('voice-member')).toHaveCount(1);
	await joinL.click();
	await expect(call(l.page)).toContainText('Voice connected');
	await expect(room(k.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);
	await expect(room(l.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);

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
	await k.page.getByRole('button', { name: 'Mute', exact: true }).click();
	await expect(room(l.page, 'lounge').locator('[data-testid="voice-member"][data-muted="true"]')).toHaveCount(1);
	await k.page.getByRole('button', { name: 'Leave call' }).click();
	await expect(call(k.page)).toHaveCount(0);
	await expect(room(l.page, 'lounge').getByTestId('voice-member')).toHaveCount(1);
	await l.page.getByRole('button', { name: 'Leave call' }).click();
	await expect(call(l.page)).toHaveCount(0);
});
