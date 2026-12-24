// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { defineConfig, devices } from '@playwright/test';
import { writeTone } from './e2e/tone';

// The web app across two servers (e2e-fed/), run by scripts/e2e-fed.sh (npm run test:e2e-fed).
export default defineConfig({
	testDir: 'e2e-fed',
	timeout: 300_000,
	expect: { timeout: 30_000 },
	workers: 1,
	reporter: 'list',
	outputDir: 'test-results-fed',
	use: { ignoreHTTPSErrors: true, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
	projects: [
		{
			name: 'chromium',
			use: {
				...devices['Desktop Chrome'],
				launchOptions: {
					args: [
						'--use-fake-device-for-media-stream',
						'--use-fake-ui-for-media-stream',
						`--use-file-for-fake-audio-capture=${writeTone('test-results-fed/tone.wav')}`,
						'--allow-loopback-in-peer-connection'
					]
				},
				permissions: ['microphone', 'camera']
			}
		},
		{
			// Firefox receives too (V1n): only the mixed screen-share spec runs here (--project firefox).
			name: 'firefox',
			testMatch: /mixed-screen\.spec\.ts/,
			use: {
				...devices['Desktop Firefox'],
				launchOptions: {
					firefoxUserPrefs: {
						'media.navigator.streams.fake': true,
						'media.navigator.permission.disabled': true,
						'media.navigator.audio.fake_frequency': 440,
						// The test SFUs offer only 127.0.0.1, which Firefox skips unless told otherwise.
						'media.peerconnection.ice.loopback': true,
						'media.autoplay.default': 0,
						'media.autoplay.block-webaudio': false,
						'media.autoplay.blocking_policy': 0
					}
				}
			}
		}
	]
});
