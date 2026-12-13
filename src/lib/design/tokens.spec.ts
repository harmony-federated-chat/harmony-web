// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';

const files = import.meta.glob<string>('/src/**/*.{svelte,css}', { query: '?raw', import: 'default', eager: true });
const appCss = files['/src/app.css'];

// Files that may hold literal colours: the generated token file, a QR code (must be black on
// white to scan) and the role colours, which are user data.
const allowed = ['/src/lib/design/tokens.css', '/src/lib/components/Qr.svelte', '/src/lib/components/RolesTab.svelte'];
const literal = /#[0-9a-fA-F]{3,8}\b|\brgba?\(/;

describe('design tokens', () => {
	it('keeps literal colours out of components and app.css', () => {
		const bad: string[] = [];
		for (const [file, text] of Object.entries(files)) {
			if (allowed.includes(file)) continue;
			text.split('\n').forEach((line, i) => {
				if (literal.test(line)) bad.push(`${file}:${i + 1}: ${line.trim()}`);
			});
		}
		expect(bad).toEqual([]);
	});

	it('uses the synced Harmony tokens (--h-*) in app.css', () => {
		const css = appCss;
		expect(css).toContain('tokens.css');
		expect(css).toMatch(/var\(--h-accent\)/);
		expect(css).toMatch(/var\(--h-font-sans\)/);
	});

	it('declares self-hosted fonts', () => {
		const css = appCss;
		expect(css).toMatch(/font-family:\s*'Inter'/);
		expect(css).toMatch(/font-family:\s*'Newsreader'/);
		expect(css).not.toMatch(/https?:\/\//);
	});
});
