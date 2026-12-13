// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Copies the generated design tokens from the sibling harmony-design repo into the web build
// (src/lib/design/tokens.css, committed, so the build never needs the sibling).
// Run: node scripts/sync-design-tokens.mjs [path to harmony-design]   (default ../harmony-design)
import { copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const design = resolve(process.argv[2] ?? join(root, '..', 'harmony-design'));
const from = join(design, 'docs', 'design', 'tokens.css');
const to = join(root, 'src', 'lib', 'design', 'tokens.css');
copyFileSync(from, to);
console.log(`${from} -> ${to}`);
