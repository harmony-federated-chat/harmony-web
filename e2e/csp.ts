// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The `test` of every spec: it fails if a browser refused something because of the
// Content-Security-Policy.
import { expect, test as base, type Browser } from '@playwright/test';

const violations: string[] = [];
const watched = new WeakSet<Browser>();

export const test = base.extend<{ csp: void }>({
	csp: [
		async ({ browser }, use) => {
			// Every context comes from here, also those of the `page` fixture.
			if (!watched.has(browser)) {
				watched.add(browser);
				const newContext = browser.newContext.bind(browser);
				browser.newContext = async (options) => {
					const context = await newContext(options);
					context.on('console', (m) => {
						// Firefox writes it with hyphens.
						if (/Content[- ]Security[- ]Policy/i.test(m.text())) violations.push(`${m.page()?.url()}: ${m.text()}`);
					});
					return context;
				};
			}
			await use();
			expect.soft(violations.splice(0), 'refused by the Content-Security-Policy').toEqual([]);
		},
		{ auto: true }
	]
});
