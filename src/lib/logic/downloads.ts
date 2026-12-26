// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The server's own page with the desktop app; it is not a route of this app. */
export const DOWNLOAD_PATH = '/download';

/** Whether the server has desktop app files to offer. Anything unexpected counts as no. */
export async function hasDownloads(fetcher: (url: string) => Promise<Response>): Promise<boolean> {
	try {
		const res = await fetcher(`${DOWNLOAD_PATH}/index.json`);
		const index: unknown = res.ok ? await res.json() : null;
		const files = (index as { files?: unknown } | null)?.files;
		return Array.isArray(files) && files.length > 0;
	} catch {
		return false;
	}
}

/** Whether `url` is made by the server (the download page and its files), not by the app's shell. */
export function isServerPage(url: string, appRoot: string): boolean {
	const page = new URL('download', appRoot);
	const { origin, pathname } = new URL(url);
	return origin === page.origin && (pathname === page.pathname || pathname.startsWith(`${page.pathname}/`));
}
