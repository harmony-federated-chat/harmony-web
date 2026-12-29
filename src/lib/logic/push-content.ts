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
	/** It can call itself anything, and is marked. */
	webhook: boolean;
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

const NAME = 40;

/** Who wrote, for a line of its own. The mark of a webhook comes after the cut: no name hides it. */
function writer(line: PushLine): string {
	const name = [...oneLine(line.by)];
	const cut = name.length > NAME ? `${name.slice(0, NAME).join('')}...` : name.join('');
	return cut && line.webhook ? `${cut} (webhook)` : cut;
}

const WORDS: Record<string, [one: string, more: string]> = { image: ['Photo', 'photos'], video: ['Video', 'videos'], audio: ['Audio', 'audio files'] };

function filesWord(files: readonly string[]): string {
	const words = files.map((f) => WORDS[f.split('/')[0]] ?? ['File', 'files']);
	if (words.length < 2) return words[0]?.[0] ?? '';
	return `${words.length} ${words.every((w) => w[1] === words[0][1]) ? words[0][1] : 'files'}`;
}

function said(line: PushLine): string {
	return [line.sticker ? 'Sticker' : filesWord(line.files), oneLine(line.text)].filter(Boolean).join(': ');
}

const something = (kind: string, count: number) => (kind === 'mention' ? 'Mentioned you' : count > 1 ? 'New messages' : 'New message');

/** Title and body of the notification that an open tab shows itself: what the choice allows. */
export function ownWords(choice: PushChoice, kind: string, m: { title: string; by: string; said: string }): { title: string; body: string } {
	if (choice === 'message') return { title: m.title, body: `${m.by}: ${m.said}` };
	if (choice === 'name') return { title: m.by, body: something(kind, 1) };
	const { title, body } = notificationFor({ kind, channel_id: 'any' });
	return { title, body };
}

/** Title and body for the messages of a push; `null` if there is nothing sure to say. */
export function contentOf(news: PushNews, choice: PushChoice, kind: string): { title: string; body: string } | null {
	const lines = news.lines.map((l) => ({ by: writer(l), said: said(l) }));
	if (choice === 'nothing' || !lines.length || lines.some((l) => !l.by || !l.said)) return null;
	if (choice === 'name') {
		return { title: [...new Set(lines.map((l) => l.by))].join(', '), body: something(kind, lines.length) };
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
	/** Lets go of the copy of the device's state; throws while a call runs. */
	free(): void;
}

/** What a notification on screen shows: its oldest and its newest message. */
export interface OnScreen {
	from?: string;
	last?: string;
}

/** Opens a reader for the server that pushed: `host`, if that is not the home server. A sign-in
 * there ends the one before it, so it is made only while no tab runs the client (`alone`). */
export async function openAt(
	open: () => Promise<Reader | undefined>,
	host: string | undefined,
	/** Runs `run` while no tab runs the client, and none can start; `false` if one does. */
	alone: (run: () => Promise<void>) => Promise<boolean>
): Promise<Reader | undefined> {
	const reader = await open();
	if (!reader || !host) return reader;
	let signedIn = false;
	try {
		signedIn = await alone(() => reader.connect(host));
		return signedIn ? reader : undefined;
	} finally {
		if (!signedIn) free(reader);
	}
}

function free(reader: Reader | undefined) {
	try {
		reader?.free();
	} catch {
		// A call that never came back still has it.
	}
}

/** What the reader rejects with when everything is read (`NoPreview::NothingNew` in the core). */
const NOTHING_NEW = 'nothing new';

/** How long a reader is shared: one that a call hangs in is left to it. */
const SHARED_MS = 5000;

/** One reader for the pushes that are read at the same time: it holds a copy of the whole state of
 * the device, and a second sign-in at a server would end the first. Freed after the last of them. */
export function sharedReader(open: () => Promise<Reader | undefined>) {
	let now: { reader: Promise<Reader | undefined>; users: number; since: number } | undefined;
	return async <T>(run: (reader: Reader) => Promise<T>): Promise<T | undefined> => {
		if (now && Date.now() - now.since > SHARED_MS) now = undefined;
		const mine = (now ??= { reader: open(), users: 0, since: Date.now() });
		mine.users++;
		try {
			const reader = await mine.reader;
			return reader && (await run(reader));
		} finally {
			if (--mine.users === 0) {
				if (now === mine) now = undefined;
				void mine.reader.then(free, () => {});
			}
		}
	};
}

/** Lets `count` through at a time, in their order; each calls what it was given when it is done. */
export function turns(count: number): () => Promise<() => void> {
	const waiting: (() => void)[] = [];
	return async () => {
		if (count > 0) count--;
		else await new Promise<void>((go) => waiting.push(go));
		let done = false;
		return () => {
			if (done) return;
			done = true;
			const next = waiting.shift();
			if (next) next();
			else count++;
		};
	};
}

export interface ContentDeps {
	choice(): Promise<PushChoice>;
	/** Runs with a reader for the server that pushed; `undefined` if there is none: nobody is signed
	 * in, or a tab runs the client. */
	use<T>(run: (reader: Reader) => Promise<T>): Promise<T | undefined>;
	/** Waits until this push may read, and gives what to call afterwards. */
	turn(): Promise<() => void>;
	/** The notification of this tag that is on screen. */
	onScreen(tag: string): Promise<OnScreen | undefined>;
	/** The newest message that a notification of this tag told of, on screen or not. */
	told(tag: string): Promise<string | undefined>;
	tell(tag: string, id: string): Promise<void>;
	/** Resolves when the time for reading is up. */
	wait(): Promise<void>;
	/** Told why there is no content, for the console. */
	note?(why: unknown): void;
}

/** `again`: its newest message was told before, so it makes no sound. */
export type ContentPush = ShownPush & OnScreen & { again?: boolean; tell?: () => Promise<void> };

/** The notification for a push payload, with its content if that could be read. Never fails. */
export async function withContent(payload: unknown, d: ContentDeps): Promise<ContentPush> {
	const present = notificationFor(payload);
	const { kind, channel_id, thread } = (payload ?? {}) as { kind?: unknown; channel_id?: unknown; thread?: unknown };
	if (present.tag !== channel_id || typeof kind !== 'string') return present;
	let before: OnScreen | undefined;
	let over = false;
	let release: (() => void) | undefined;
	const read = async (): Promise<ContentPush | undefined> => {
		const choice = await d.choice();
		if (choice === 'nothing') return;
		before = await d.onScreen(present.tag);
		// A mention in a thread, which is not read here: what is on screen would not tell of it.
		if (thread === true) return { ...present, ...before };
		release = await d.turn();
		if (over) return release(), undefined;
		return d.use(async (reader) => {
			const news = await reader.read(JSON.stringify(payload), before?.from);
			const content = contentOf(news, choice, kind);
			if (!content) return;
			const last = news.lines[news.lines.length - 1].id;
			const again = before?.last === last || (await d.told(present.tag).catch(() => undefined)) === last;
			// Last, so that nothing is waited for between this and what is shown.
			if (!(await reader.signedIn())) return;
			const tell = () => d.tell(present.tag, last).catch(() => {});
			return { ...present, ...content, from: news.lines[0].id, last, tell, ...(again && { again }) };
		});
	};
	let nothingNew = false;
	const none = (why: unknown) => {
		if (!over) d.note?.(why);
		if (!over && (why as Error)?.message === NOTHING_NEW) nothingNew = true;
		return undefined;
	};
	const shown = await Promise.race([read().catch(none), d.wait().then(() => none('it took too long'))]);
	over = true;
	release?.();
	// Read on another device before the push came: a push must show something, so this goes by itself.
	if (nothingNew) return { ...present, title: 'Nothing new', body: '', transient: true };
	return shown ?? (before?.from ? { ...present, from: before.from } : present);
}

/** Answers one push: `show` in turn after those of the same tag, then the wait for the reader, which
 * may still be loading. That is outside the queue: a slow load holds back no later notification. */
export function answerPush(queue: ReturnType<typeof perTag>, tag: string, show: () => Promise<void>, loading: () => Promise<unknown> | undefined): Promise<unknown> {
	return queue(tag, show).then(() => loading()?.catch(() => {}));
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
