// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { hasDownloads, isServerPage } from './downloads';

const answer = (body: string, status = 200) => async () => new Response(body, { status });

describe('hasDownloads', () => {
	it('is true when the server lists files', async () => {
		expect(await hasDownloads(answer('{"files":[{"name":"h.exe"}]}'))).toBe(true);
	});
	it('is false without files, without the route and without a connection', async () => {
		expect(await hasDownloads(answer('{"files":[]}'))).toBe(false);
		expect(await hasDownloads(answer('{}'))).toBe(false);
		expect(await hasDownloads(answer('null'))).toBe(false);
		expect(await hasDownloads(answer('not found', 404))).toBe(false);
		expect(await hasDownloads(answer('<html>the web client</html>'))).toBe(false);
		expect(await hasDownloads(() => Promise.reject(new TypeError('offline')))).toBe(false);
	});
});

describe('isServerPage', () => {
	const root = 'https://h.example/';
	it('is true for the download page and what lies under it', () => {
		for (const path of ['download', 'download/', 'download/index.json', 'download/files/h.exe'])
			expect(isServerPage(root + path, root), path).toBe(true);
	});
	it('is false for the app and other origins', () => {
		for (const url of [root, root + 'downloads', root + 'channels/download', 'https://other.example/download'])
			expect(isServerPage(url, root), url).toBe(false);
	});
});
