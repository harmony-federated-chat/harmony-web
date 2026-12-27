// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { defineConfig, devices } from '@playwright/test';
import { writeTone } from './e2e/tone';

// Run by scripts/e2e.sh (npm run test:e2e) against a local stack; see there.
/** The browser of every test. */
const use = {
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
};

/** Voice and camera: sensitive to load, so they run one at a time, after the rest. */
const media = ['**/voice.spec.ts', '**/calls.spec.ts'];
/** Needs a server that requires passkeys, which the other tests' scripted sign-ins do not have. */
const passkey = ['**/passkey.spec.ts'];

export default defineConfig({
	testDir: 'e2e',
	timeout: 300_000,
	expect: { timeout: 30_000 },
	workers: Number(process.env.E2E_WORKERS ?? 4),
	reporter: 'list',
	use: {
		baseURL: process.env.HARMONY_URL,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	// scripts/e2e.sh runs them one after the other; each has its own directory, so that a later
	// one keeps what the earlier ones left.
	projects: [
		{ name: 'chromium', testIgnore: [...media, ...passkey], outputDir: 'test-results/chromium', use },
		{ name: 'media', testMatch: media, workers: 1, outputDir: 'test-results/media', use },
		{ name: 'passkey', testMatch: passkey, outputDir: 'test-results/passkey', use }
	]
});
