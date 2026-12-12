// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { defineConfig, devices } from '@playwright/test';

// Run by scripts/e2e.sh (npm run test:e2e) against a local stack; see there.
export default defineConfig({
	testDir: 'e2e',
	timeout: 600_000,
	expect: { timeout: 30_000 },
	workers: 1,
	reporter: 'list',
	outputDir: 'test-results',
	use: {
		baseURL: process.env.HARMONY_URL,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }]
});
