// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { defineConfig, devices } from '@playwright/test';
import { writeTone } from './e2e/tone';

// Run by scripts/e2e.sh (npm run test:e2e) against a local stack; see there.
export default defineConfig({
	testDir: 'e2e',
	timeout: 900_000,
	expect: { timeout: 30_000 },
	workers: 1,
	reporter: 'list',
	outputDir: 'test-results',
	use: {
		baseURL: process.env.HARMONY_URL,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	projects: [
		{
			name: 'chromium',
			use: {
				...devices['Desktop Chrome'],
				// Voice (e2e/voice.spec.ts): a fake microphone, camera and screen, and WebRTC to the
				// stack's loopback address.
				launchOptions: {
					args: [
						'--use-fake-device-for-media-stream',
						'--use-fake-ui-for-media-stream',
						`--use-file-for-fake-audio-capture=${writeTone('test-results/tone.wav')}`,
						'--auto-select-desktop-capture-source=Entire screen',
						'--allow-loopback-in-peer-connection'
					]
				},
				permissions: ['microphone', 'camera']
			}
		}
	]
});
