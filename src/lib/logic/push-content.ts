// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Who wrote and what, in the notification of a push (harmony-chat §2.21.5). The push itself names
// only the channel: the service worker reads the message with what this device already holds
// (crate harmony-push-wasm, which changes nothing) and words it here. Anything else than a message
// that was read and checked in time shows what a push alone can say (`notificationFor`).
import { notificationFor, pushScope, type ShownPush } from './push';
import { snippet } from './snippet';

/** What notifications say on this device: "Name and message", "Name only", "Nothing about it". */
export type PushChoice = 'message' | 'name' | 'nothing';

export const asChoice = (v: unknown): PushChoice => (v === 'name' || v === 'nothing' ? v : 'message');

/** A message as the core's `PushReader` gives it: plain text, spoilers hidden. */
export interface PushLine {
	id: string;
	by: string;
	text: string;
	sticker: boolean;
	/** The MIME types of the attachments. */
	files: string[];
}

export interface PushNews {
	/** The community; `null` for a DM. */
	community: string | null;
	/** The channel, or the name of a group. */
	channel: string | null;
	group: boolean;
	/** The newest message last. */
	lines: PushLine[];
}

/** One line, without the characters that turn the writing direction around: a name must not be
 * able to rearrange what stands beside it. */
const oneLine = (s: string) => snippet(s.replace(/[‎‏‪-‮⁦-⁩]/gu, ''));

const WORDS: Record<string, [one: string, more: string]> = { image: ['Photo', 'photos'], video: ['Video', 'videos'], audio: ['Audio', 'audio files'] };

function filesWord(files: readonly string[]): string {
	const words = files.map((f) => WORDS[f.split('/')[0]] ?? ['File', 'files']);
	if (words.length < 2) return words[0]?.[0] ?? '';
	return `${words.length} ${words.every((w) => w[1] === words[0][1]) ? words[0][1] : 'files'}`;
}

function said(line: PushLine): string {
	return [line.sticker ? 'Sticker' : filesWord(line.files), oneLine(line.text)].filter(Boolean).join(': ');
}

/** Title and body for the messages of a push; `null` if there is nothing sure to say. */
export function contentOf(news: PushNews, choice: PushChoice, kind: string): { title: string; body: string } | null {
	const lines = news.lines.map((l) => ({ by: oneLine(l.by), said: said(l) }));
	if (choice === 'nothing' || !lines.length || lines.some((l) => !l.by || !l.said)) return null;
	if (choice === 'name') {
		const body = kind === 'mention' ? 'Mentioned you' : lines.length > 1 ? 'New messages' : 'New message';
		return { title: [...new Set(lines.map((l) => l.by))].join(', '), body };
	}
	const channel = oneLine(news.channel ?? '');
	if (news.community === null && !news.group) return { title: lines[lines.length - 1].by, body: lines.map((l) => l.said).join('\n') };
	if (news.community !== null && !channel) return null;
	const title = news.community === null ? channel || 'Group' : `#${channel} - ${oneLine(news.community)}`;
	return { title, body: lines.map((l) => `${l.by}: ${l.said}`).join('\n') };
}

/** The server that `pushScope` made this scope (relative to the app's root) for. */
export function hostOfScope(scope: string): string | undefined {
	const slug = /^push\/([^/]+)\/$/.exec(scope)?.[1];
	const host = slug?.replace(/_([0-9a-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
	return host && pushScope(host) === scope ? host : undefined;
}

/** The core's `PushReader`. */
export interface Reader {
	connect(host: string): Promise<void>;
	/** Rejects with why nothing is to be said. */
	read(payload: string, since?: string): Promise<PushNews>;
	signedIn(): Promise<boolean>;
}

/** What a notification on screen shows: its oldest and its newest message. */
export interface OnScreen {
	from?: string;
	last?: string;
}

export interface ContentDeps {
	/** The server that pushed, if it is not the home server. */
	host?: string;
	choice(): Promise<PushChoice>;
	/** `undefined` if nobody is signed in. */
	open(): Promise<Reader | undefined>;
	/** Runs `run` while no tab runs the client, and none can start; `false` if one does. */
	alone(run: () => Promise<void>): Promise<boolean>;
	/** The notification of this tag that is on screen. */
	onScreen(tag: string): Promise<OnScreen | undefined>;
	/** Resolves when the time for reading is up. */
	wait(): Promise<void>;
	/** Told why there is no content, for the console. */
	note?(why: unknown): void;
}

/** `again`: it shows the same newest message as before, so it makes no sound. */
export type ContentPush = ShownPush & OnScreen & { again?: boolean };

/** The notification for a push payload, with its content if that could be read. Never fails. */
export async function withContent(payload: unknown, d: ContentDeps): Promise<ContentPush> {
	const present = notificationFor(payload);
	const { kind, channel_id } = (payload ?? {}) as { kind?: unknown; channel_id?: unknown };
	if (present.tag !== channel_id || typeof kind !== 'string') return present;
	let before: OnScreen | undefined;
	const read = async (): Promise<ContentPush | undefined> => {
		const choice = await d.choice();
		if (choice === 'nothing') return;
		before = await d.onScreen(present.tag);
		const reader = await d.open();
		if (!reader) return;
		if (d.host && !(await d.alone(() => reader.connect(d.host!)))) return;
		const news = await reader.read(JSON.stringify(payload), before?.from);
		const content = contentOf(news, choice, kind);
		if (!content || !(await reader.signedIn())) return;
		const last = news.lines[news.lines.length - 1].id;
		return { ...present, ...content, from: news.lines[0].id, last, ...(before?.last === last && { again: true }) };
	};
	let over = false;
	const none = (why: unknown) => {
		if (!over) d.note?.(why);
		return undefined;
	};
	const shown = await Promise.race([read().catch(none), d.wait().then(() => none('it took too long'))]);
	over = true;
	return shown ?? (before?.from ? { ...present, from: before.from } : present);
}

/** Runs the pushes of one tag after each other: each continues what the one before it shows. */
export function perTag() {
	const last = new Map<string, Promise<unknown>>();
	return <T>(tag: string, run: () => Promise<T>): Promise<T> => {
		const now = (last.get(tag) ?? Promise.resolve()).then(run);
		const done = now.catch(() => {});
		last.set(tag, done);
		void done.then(() => last.get(tag) === done && last.delete(tag));
		return now;
	};
}
