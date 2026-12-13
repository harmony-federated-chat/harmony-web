// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The installable app on a production build: manifest, service worker, offline shell, Cache Storage.
import { expect, test, type Page } from '@playwright/test';

async function controlled(page: Page) {
	await page.goto('/login');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

test('the manifest is linked and meets the installability requirements', async ({ page, request }) => {
	await page.goto('/login');
	const href = await page.locator('link[rel="manifest"]').getAttribute('href');
	expect(href).toBeTruthy();
	const res = await request.get(new URL(href!, page.url()).href);
	expect(res.ok()).toBe(true);
	const m = await res.json();
	expect(m.name).toBe('Harmony');
	expect(m.display).toBe('standalone');
	expect(m.start_url).toBeTruthy();
	expect(m.theme_color).toMatch(/^#/);
	expect(m.background_color).toMatch(/^#/);
	const sizes = m.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes}:${i.purpose ?? 'any'}`);
	for (const s of ['192x192:any', '512x512:any', '512x512:maskable']) expect(sizes).toContain(s);
	for (const icon of m.icons) {
		const r = await request.get(new URL(icon.src, res.url()).href);
		expect(r.ok()).toBe(true);
		expect(r.headers()['content-type']).toContain('image/png');
	}
});

test('offline reload shows the shell and the reconnect banner; back online clears it', async ({ page, context }) => {
	await controlled(page);
	await expect(page.getByRole('status').filter({ hasText: /offline/i })).toHaveCount(0);
	await context.setOffline(true);
	await page.reload();
	// The app itself ran from the cached shell (an error page would not set this title).
	await expect(page).toHaveTitle(/Harmony/);
	await expect(page.getByRole('status').filter({ hasText: /offline/i })).toBeVisible();
	await context.setOffline(false);
	await expect(page.getByRole('status').filter({ hasText: /offline/i })).toHaveCount(0);
});

test('Cache Storage holds only static app assets', async ({ page }) => {
	await controlled(page);
	await page.goto('/channels/@me').catch(() => {});
	const entries = await page.evaluate(async () => {
		const out: string[] = [];
		for (const name of await caches.keys())
			for (const req of await (await caches.open(name)).keys()) out.push(new URL(req.url).pathname);
		return out;
	});
	expect(entries.length).toBeGreaterThan(5);
	expect(entries).toContain('/manifest.webmanifest');
	for (const p of entries) {
		expect(p).not.toMatch(/^\/(api|auth|media|_matrix|ws)\b/);
		expect(p).toMatch(/^\/(_app\/|manifest\.webmanifest|icons\/|fonts\/|brand\/|robots\.txt|$)/);
	}
});
