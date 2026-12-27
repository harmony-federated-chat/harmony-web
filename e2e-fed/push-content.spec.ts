// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A push of another server while the app is closed: the worker registered for that server signs in
// there by itself, and reads the message. While a tab runs the client it does not.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { pushScope } from '../src/lib/logic/push';
import { device, origin } from './helpers';

// The test CA: `ignoreHTTPSErrors` does not count for the script of a service worker.
test.use({ channel: 'chromium', launchOptions: { args: ['--ignore-certificate-errors'] } });

test('a push of another server shows its message, and only the kind while a tab is open', async ({ browser }) => {
	test.setTimeout(180_000);
	// Ada starts the chat, so it is at her server.
	const berit = await device(browser, 'berit');
	await berit.context.grantPermissions(['notifications'], { origin: origin('b') });
	await berit.page.goto(`${origin('b')}/settings`);
	await berit.page.getByRole('button', { name: 'Invite to DM' }).click();
	const links = berit.page.getByRole('dialog', { name: 'Invite to DM' });
	await links.getByRole('button', { name: 'New link' }).click();
	const personal = (await links.locator('code.link').first().innerText()).trim();

	const ada = await device(browser, 'ada');
	await ada.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Join with an invite' }).click();
	await ada.page.getByLabel('Invite link or code').fill(personal);
	await ada.page.getByRole('button', { name: 'Continue' }).click();
	await ada.page.getByRole('button', { name: 'Start the chat' }).click();
	await expect(ada.page).toHaveURL(/\/channels\/@me\/(?!draft)[^/]+$/);
	const channel_id = new URL(ada.page.url()).pathname.split('/').pop()!;
	const say = async (page: Page, text: string) => {
		const box = page.getByRole('textbox', { name: /^Message/ });
		await box.fill(text);
		await box.press('Enter');
		await expect(page.getByRole('log').getByText(text)).toBeVisible();
		await expect(page.getByRole('log').locator('.msg.pending')).toHaveCount(0);
	};
	await say(ada.page, 'hello from a');
	await berit.page.goto(`${origin('b')}/channels/@me/${channel_id}`);
	await expect(berit.page.getByRole('log').getByText('hello from a')).toBeVisible({ timeout: 30_000 });
	await say(berit.page, 'hello back');
	await expect(ada.page.getByRole('log').getByText('hello back')).toBeVisible({ timeout: 30_000 });
	await berit.page.waitForTimeout(2000);

	// The worker of the other server, as the app registers it (push-browser.ts).
	const scope = `/${pushScope(new URL(origin('a')).host)}`;
	await berit.page.evaluate(async (scope) => {
		const script = (await navigator.serviceWorker.ready).active!.scriptURL;
		const reg = await navigator.serviceWorker.register(script, { scope });
		while (!reg.active) await new Promise((ok) => setTimeout(ok, 100));
	}, scope);
	berit.context.on('serviceworker', (w) => w.on('console', (m) => console.log(`[worker] ${m.text()}`)));
	for (const w of berit.context.serviceWorkers()) w.on('console', (m) => console.log(`[worker] ${m.text()}`));
	const cdp = await berit.context.newCDPSession(berit.page);
	let id = '';
	cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => {
		for (const r of e.registrations) if (r.scopeURL === origin('b') + scope) id = r.registrationId;
	});
	await cdp.send('ServiceWorker.enable');
	await expect.poll(() => id).not.toBe('');
	const deliver = () => cdp.send('ServiceWorker.deliverPushMessage', { origin: origin('b'), registrationId: id, data: JSON.stringify({ v: 1, kind: 'dm', channel_id }) });
	const shown = () =>
		berit.page.evaluate(async (scope) => {
			const reg = (await navigator.serviceWorker.getRegistration(scope))!;
			return (await reg.getNotifications()).map((n) => [n.title, n.body]);
		}, scope);

	await berit.page.goto(`${origin('b')}/icons/icon-192.png`);
	await say(ada.page, 'are you there');
	await deliver();
	await expect.poll(async () => (await shown())[0]?.[1], { timeout: 15_000 }).toContain('are you there');
	expect((await shown())[0][0]).toMatch(/^ada/);

	// A tab runs the client: its sign-in there is left alone.
	await berit.page.goto(`${origin('b')}/settings`);
	await expect(berit.page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
	await berit.page.waitForTimeout(5000);
	await deliver();
	await expect.poll(shown).toEqual([['New direct message', 'Open Harmony to read it.']]);

	// The app signs in there itself afterwards, and goes on.
	await berit.page.goto(`${origin('b')}/channels/@me/${channel_id}`);
	await expect(berit.page.getByRole('log').getByText('are you there')).toBeVisible({ timeout: 30_000 });
	await say(berit.page, 'yes I am');
	// It was read: nothing of it stays on the screen.
	await berit.page.goto(`${origin('b')}/icons/icon-192.png`);
	expect(await shown()).toEqual([]);
});
