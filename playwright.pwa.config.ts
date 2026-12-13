// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { defineConfig, devices } from '@playwright/test';

// The installable app (e2e-pwa/): a production build on the mock backend served by `vite preview`,
// because the service worker only exists in the built app. `channel: 'chromium'` is the full browser
// in the new headless mode: the default headless shell never grants the notification permission. Run by scripts/e2e-pwa.sh.
const port = Number(process.env.PWA_PORT ?? 4174);

export default defineConfig({
	testDir: 'e2e-pwa',
	timeout: 60_000,
	expect: { timeout: 10_000 },
	workers: 1,
	reporter: 'list',
	outputDir: 'test-results-pwa',
	use: { baseURL: `http://localhost:${port}`, ...devices['Desktop Chrome'], channel: 'chromium' },
	webServer: {
		command: `VITE_BACKEND=mock npx vite build && npx vite preview --port ${port} --strictPort`,
		url: `http://localhost:${port}/login`,
		reuseExistingServer: false,
		timeout: 180_000
	}
});
