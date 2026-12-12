// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Bots on the real backend (F2h): Heidi makes a bot with a key in Settings, adds and revokes a key,
// and the bot signs in with its key (a session with the bot's address; a revoked key does not work).
//
// Not covered here: the bot joining a community and receiving a member's `/command`. The chat API
// needs a bot session with an enrolled certificate and its own end-to-end encryption state, which
// only the Rust client has. harmony-client's `a_bot_registers_a_command_and_receives_its_invocation_decrypted`
// covers the bot side; `app.commands.spec.ts` covers the web client sending the command.
import { expect, test } from '@playwright/test';
import { HEIDI, device, idpPasskey, maybeStepUp } from './helpers';

const base = process.env.HARMONY_URL!;
const CORE = `${base}/.p2/core/v1`;

const bearer = (token: string) => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json' });

async function botLogin(key: string) {
	return fetch(`${CORE}/bot/token`, { method: 'POST', headers: bearer(key), body: JSON.stringify({ client_hint: 'e2e bot' }) });
}

test('a bot with keys, signed in with its key', async ({ browser }) => {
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
	// The identity provider throttles sign-ins: leave a gap between confirmations.
	await page.waitForTimeout(45_000);
	await card.getByRole('button', { name: 'Revoke key Key 2' }).click();
	await maybeStepUp(page, passkeys, () => card.getByRole('button', { name: /^Really\? Revoke/ }).click(), () => expect(card.getByText('Key 2')).toHaveCount(0));

	// --- The bot signs in with its key; the revoked key does not work.
	const ok = await botLogin(key1);
	expect(ok.status).toBe(200);
	const session = (await ok.json()) as { access_token: string; session: { fid: string } };
	expect(session.session.fid).toMatch(/^robot@/);
	expect((await botLogin(key2)).ok).toBe(false);
});
