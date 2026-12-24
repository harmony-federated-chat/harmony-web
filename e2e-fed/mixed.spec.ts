// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A web user of a and a desktop user of b in one voice channel (V1l). The desktop side is the test
// `bob_on_b_is_in_a_voice_channel_with_a_web_user_of_a` of harmony-desktop, run at the same time by
// its scripts/desktop-fed-smoke.sh (FED_SMOKE_MIXED_WEB=1) with MIXED_DIR shared: this side writes
// the invite link, bob writes `bob-in` once he hears us, we write `web-done` once we decrypted him.
import { expect } from '@playwright/test';
import { test } from '../e2e/csp';
import { writeFileSync, existsSync } from 'node:fs';
import { bothHear, call, community, connected, room } from './helpers';

const dir = process.env.MIXED_DIR;

test('a web user of a and a desktop user of b hear each other in one room', async ({ browser }) => {
	test.skip(!dir, 'run by the desktop federation smoke (MIXED_DIR)');
	test.setTimeout(400_000);
	const { k, joinK, invite } = await community(browser, 'axel');
	await joinK.click();
	await connected(k.page, 'axel (web, a)');
	writeFileSync(`${dir}/invite`, invite);
	await expect.poll(() => existsSync(`${dir}/bob-in`), { timeout: 300_000 }).toBe(true);
	await expect(room(k.page, 'lounge').getByTestId('voice-member')).toHaveCount(2);
	// Bob's audio (a 660 Hz tone, SFrame) arrives decrypted.
	await bothHear(k.page);
	writeFileSync(`${dir}/web-done`, '1');
	await call(k.page).getByRole('button', { name: 'Leave call' }).click();
});
