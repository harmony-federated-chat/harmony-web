// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Bots on the real backend (F2h): Heidi makes a bot with a key in Settings, adds and revokes a key,
// and the bot signs in with its key (a session with the bot's address; a revoked key does not work).
// The bot joins her community and registers a command over the API; Ivan, a member, sees the
// command appear live and uses it, so it is sent as a command invocation.
//
// Not covered: the bot receiving the invocation decrypted. That needs a bot with its own
// end-to-end encryption state, which only the Rust client has; harmony-client's
// `a_bot_registers_a_command_and_receives_its_invocation_decrypted` covers it.
import { expect, test } from '@playwright/test';
import { HEIDI, IVAN, composer, device, idpPasskey, maybeStepUp, send } from './helpers';

const base = process.env.HARMONY_URL!;
const CORE = `${base}/.p2/core/v1`;
const CHAT = `${base}/.p2/harmony-chat/v0`;

const bearer = (token: string) => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json' });

async function botLogin(key: string) {
	return fetch(`${CORE}/bot/token`, { method: 'POST', headers: bearer(key), body: JSON.stringify({ client_hint: 'e2e bot' }) });
}

test('a bot with keys, signed in with its key, and a command used by a member', async ({ browser }) => {
	test.setTimeout(300_000);
	const h = await device(browser, HEIDI);
	const page = h.page;
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const passkeys = await idpPasskey(h.context);

	// --- Make the bot. Its key is shown once.
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Bots', exact: true }).click();
	await page.getByRole('textbox', { name: 'Bot username' }).fill('robot');
	await page.getByRole('textbox', { name: 'Bot display name' }).fill('Robot');
	await maybeStepUp(page, passkeys, () => page.getByRole('button', { name: 'Make bot' }).click(), () => expect(page.getByTestId('bot-secret')).toContainText('bsat_'));
	const key1 = (await page.getByTestId('bot-secret').textContent())!.trim();
	await page.getByRole('button', { name: 'I have saved it' }).click();
	await expect(page.getByTestId('bot-secret')).toHaveCount(0);
	const card = page.getByTestId('bot-robot');
	await expect(card.getByText('default')).toBeVisible();

	// --- A second key, then revoking it (asks twice).
	await maybeStepUp(page, passkeys, () => card.getByRole('button', { name: 'Add a key' }).click(), () => expect(page.getByTestId('bot-secret')).toContainText('bsat_'));
	const key2 = (await page.getByTestId('bot-secret').textContent())!.trim();
	expect(key2).not.toBe(key1);
	await page.getByRole('button', { name: 'I have saved it' }).click();
	await expect(card.getByText('Key 2')).toBeVisible();
	await card.getByRole('button', { name: 'Revoke key Key 2' }).click();
	await maybeStepUp(page, passkeys, () => card.getByRole('button', { name: /^Really\? Revoke/ }).click(), () => expect(card.getByText('Key 2')).toHaveCount(0));

	// --- The bot signs in with its key; the revoked key does not work.
	const ok = await botLogin(key1);
	expect(ok.status).toBe(200);
	const session = (await ok.json()) as { access_token: string; session: { fid: string } };
	expect(session.session.fid).toMatch(/^robot@/);
	expect((await botLogin(key2)).ok).toBe(false);

	// --- A community, with the bot and Ivan in it.
	await page.getByRole('link', { name: /Back to chat/ }).click();
	await page.getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill('Botland');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const community = page.url().split('/channels/')[1].split('/')[0];
	await page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await page.getByLabel('Invite link').inputValue();
	await page.keyboard.press('Escape');
	const code = invite.split('/').pop()!;

	const i = await device(browser, IVAN);
	await expect(i.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await i.page.goto(invite);
	await i.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(i.page).toHaveURL(new RegExp(`/channels/${community}/`));
	await expect(composer(i.page)).toBeVisible();

	const joined = await fetch(`${CHAT}/invites/${code}/accept`, { method: 'POST', headers: bearer(session.access_token), body: '{}' });
	expect(joined.ok, `the bot joins: ${joined.status}`).toBe(true);
	const registered = await fetch(`${CHAT}/communities/${community}/commands`, {
		method: 'PUT',
		headers: bearer(session.access_token),
		body: JSON.stringify({ commands: [{ name: 'roll', description: 'Rolls a die', options: [] }] })
	});
	expect(registered.ok, `the bot registers a command: ${registered.status}`).toBe(true);

	// --- Ivan sees the command live, and uses it: it is offered, and sent as a command.
	await composer(i.page).fill('/ro');
	await expect(i.page.getByRole('option', { name: /roll/ })).toBeVisible();
	await composer(i.page).fill('');
	await send(i.page, '/roll');
	await expect(i.page.getByRole('log').getByRole('article').filter({ hasText: 'roll' }).first()).toBeVisible();
});
