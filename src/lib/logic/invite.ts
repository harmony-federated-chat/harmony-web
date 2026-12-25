// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// An invite link opened by someone who is not signed in here (UX 2a). The code and the server in a
// link are anybody's to choose, so both are checked and only a host and a port are ever gone to.

import { invitePath, parseInvite } from './routes';

const AUTHORITY = /^(\[[0-9a-f:.]+\]|[\p{L}\p{M}\p{N}-]+(\.[\p{L}\p{M}\p{N}-]+)*)(:\d{1,5})?$/iu;
const MAX_SERVER = 255;
export const NOT_SECURE = 'This address is not secure. Use https://.';

const isLocalName = (host: string) => /^(localhost|.+\.localhost)$/.test(host);

/** The origin of the server someone typed: `server`, `name@server` or a web address. Always
 * https, but for a localhost name written out with `http://`. `null` for anything else. */
export function serverOrigin(input: string): string | null {
	const text = input.trim();
	if (text.length > MAX_SERVER) return null;
	const web = /^(https?):\/\/([^/?#@\\\s]+)\/?$/i.exec(text);
	const authority = web ? web[2] : /^(?:@?[^\s/\\@:?#]+@)?([^\s/\\@?#]+)$/.exec(text)?.[1];
	if (!authority || !AUTHORITY.test(authority)) return null;
	// A bare word is a typo, not a server (and a bare number would be read as an IP address).
	if (!/[.[]/.test(authority) && !/^localhost(:|$)/i.test(authority)) return null;
	let url: URL;
	try {
		url = new URL(`${web?.[1] ?? 'https'}://${authority}`);
	} catch {
		return null;
	}
	if (url.port === '0' || (url.protocol === 'http:' && !isLocalName(url.hostname))) return null;
	return url.origin;
}

/** Why `serverOrigin` refuses what was typed, or '' if it takes it. */
export function serverError(input: string): string {
	if (serverOrigin(input)) return '';
	return /^\s*http:\/\//i.test(input) ? NOT_SECURE : 'Enter a server like example.org, or your address name@example.org.';
}

/** The `?host=` of an invite link, as the browser would go to it (a look-alike name comes out
 * in punycode), or `null`. */
export function linkHost(host: string): string | null {
	if (host.length > MAX_SERVER || !AUTHORITY.test(host)) return null;
	try {
		return new URL(`https://${host}`).host;
	} catch {
		return null;
	}
}

export const validCode = (code: string) => /^[^/\\?#%\s]{1,128}$/.test(code) && code !== '.' && code !== '..';

/** A name from a server, cut so that it cannot fill the page. */
export function clip(text: string, max: number): string {
	const t = text.trim();
	return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** The invite on the web app of the person's own server: only the code and the server it is on. */
export function inviteOnServer(origin: string, code: string, here: string): string {
	const { host } = parseInvite(`${here}/invite/${encodeURIComponent(code)}`, []);
	return `${origin}${invitePath(code, host)}`;
}

/** Where to go after signing in: a path of this app, never another site. */
export function safeNext(next: string | null): string {
	// Read as the browser reads it, which drops tabs and line breaks.
	const here = 'https://app.invalid';
	try {
		if (next?.startsWith('/') && new URL(next, here).origin === here) return next;
	} catch {
		// `//` and the like name no address at all.
	}
	return '/channels/@me';
}
