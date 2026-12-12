// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { defineConfig, devices } from '@playwright/test';

// The phone layout (e2e-mobile/), on the in-memory mock backend: no server needed. Run by
// scripts/e2e-mobile.sh (npm run test:e2e-mobile). The iPhone profile is run on Chromium because
// the Playwright image has it; the viewport, touch and device scale are what matter here.
const { defaultBrowserType: _ignored, ...iphone } = devices['iPhone 13'];
const port = Number(process.env.MOBILE_PORT ?? 4173);

export default defineConfig({
	testDir: 'e2e-mobile',
	timeout: 60_000,
	expect: { timeout: 10_000 },
	workers: 1,
	// The vite dev server sometimes stalls a page load ("transport was disconnected"): one retry.
	retries: 1,
	reporter: 'list',
	outputDir: 'test-results-mobile',
	use: { baseURL: `http://localhost:${port}` },
	webServer: {
		command: `VITE_BACKEND=mock npx vite dev --port ${port} --strictPort`,
		url: `http://localhost:${port}/login`,
		reuseExistingServer: false,
		timeout: 120_000
	},
	projects: [
		{ name: 'iphone', use: { ...iphone, browserName: 'chromium' } },
		{ name: 'pixel', use: { ...devices['Pixel 7'] } },
		{ name: 'narrow360', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } } }
	]
});
