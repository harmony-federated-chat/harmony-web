// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A break the gateway session does not survive (K2): what was said, changed and removed meanwhile
// is shown once the app is back, without a reload of the page.
import { expect, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';
import { test } from './csp';
import { VICTOR, WENDY, composer, device, slow, timeline } from './helpers';

/** Passes the gateway sockets through the test, which can then end the session for good: the app
 * is told it cannot be resumed (4010) and gets no new connection until `restore`. */
async function gateway(context: BrowserContext) {
	const open: { app: WebSocketRoute; server: WebSocketRoute }[] = [];
	let down = false;
	await context.routeWebSocket(/\/\.p2\/core\/v1\/gateway/, (app) => {
		if (down) {
			void app.close({ code: 4000, reason: 'down for the test' });
			return;
		}
		const server = app.connectToServer();
		open.push({ app, server });
		app.onMessage((m) => server.send(m));
		server.onMessage((m) => app.send(m));
	});
	return {
		async cut() {
			down = true;
			for (const s of open.splice(0)) {
				await s.app.close({ code: 4010, reason: 'cut by the test' });
				await s.server.close({ code: 4000, reason: 'cut by the test' });
			}
		},
		restore() {
			down = false;
		}
	};
}

const message = (page: Page, text: string) => timeline(page).getByRole('article').filter({ hasText: text });

/** The toolbar shows on hover; a plain click would lose the hover. */
const tool = (page: Page, text: string, name: string) => message(page, text).getByRole('button', { name }).dispatchEvent('click');

test('messages, edits and deletes of a break without resume show without a reload', async ({ browser }) => {
	test.setTimeout(240_000);
	const a = await device(browser, VICTOR);
	await a.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a.page.getByLabel('Community name').fill('Break');
	await a.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await a.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a.page.getByLabel('Invite link').inputValue();
	await a.page.keyboard.press('Escape');

	const b = await device(browser, WENDY);
	await expect(b.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const link = await gateway(b.context);
	await b.page.goto(`/invite/${invite.split('/invite/')[1]}`);
	await b.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(composer(b.page)).toBeVisible();
	await slow(a.page, 'to be edited');
	await slow(a.page, 'to be deleted');
	await expect(timeline(b.page).getByText('to be deleted')).toBeVisible({ timeout: 30_000 });
	await composer(b.page).fill('not sent yet');

	await link.cut();
	await slow(a.page, 'said during the break');
	await tool(a.page, 'to be edited', 'Edit message');
	await a.page.getByRole('textbox', { name: 'Edit message' }).fill('edited during the break');
	await a.page.getByRole('textbox', { name: 'Edit message' }).press('Enter');
	await a.page.waitForTimeout(1500);
	await tool(a.page, 'to be deleted', 'Delete message');
	await a.page.getByRole('dialog', { name: 'Delete message?' }).getByRole('button', { name: 'Delete' }).click();
	await expect(timeline(a.page).getByText('to be deleted')).toHaveCount(0);
	await expect(timeline(b.page).getByText('said during the break')).toHaveCount(0);
	link.restore();

	await expect(timeline(b.page).getByText('said during the break')).toBeVisible({ timeout: 90_000 });
	await expect(timeline(b.page).getByText('edited during the break')).toBeVisible();
	await expect(timeline(b.page).getByText('to be deleted')).toHaveCount(0);
	await expect(composer(b.page)).toHaveValue('not sent yet');
});
