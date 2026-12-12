// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT
//
// Renders the app icons (static/icons/) from harmony-design's icon.svg with Chromium; run in the
// Playwright image: node scripts/gen-icons.mjs <path to icon.svg>. The "any" icons keep the
// rounded corners, the maskable one is full-bleed (the OS crops it; the mark sits in the safe zone).
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';

const svg = readFileSync(process.argv[2], 'utf8');
const full = svg.replace(/rx="28"/, 'rx="0"');
const jobs = [
	['icon-192.png', svg, 192],
	['icon-512.png', svg, 512],
	['icon-maskable-512.png', full, 512],
	['apple-touch-icon.png', full, 180]
];
mkdirSync('static/icons', { recursive: true });
const browser = await chromium.launch();
for (const [name, source, size] of jobs) {
	const page = await browser.newPage({ viewport: { width: size, height: size } });
	await page.setContent(`<body style="margin:0;background:transparent">${source.replace(/<svg /, `<svg style="display:block;width:${size}px;height:${size}px" `)}</body>`);
	await page.screenshot({ path: `static/icons/${name}`, omitBackground: true });
	await page.close();
}
await browser.close();
