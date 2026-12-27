// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ fallback: 'index.html' }),
			// The service worker answers every path with the one shell, so its links must not be relative
			// (the fallback page's are not; this makes `vite preview`'s the same).
			paths: { relative: false }
		})
	],
	// The worker is also registered as a classic script (`push-browser.ts`), where `import.meta`, which
	// the glue of wasm-bindgen has, is a syntax error.
	environments: { serviceWorker: { define: { 'import.meta.url': 'self.location.href' } } },
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					// So the design-token test can read the raw CSS files.
					css: true,
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
