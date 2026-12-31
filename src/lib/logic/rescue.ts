// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A client that has stopped answering is loaded again by the page itself. What was written comes
// back in the input fields, and what the client was waiting for is told in the console after it.

/** How long the client may give no answer on a page that is shown and online. */
export const STUCK_MS = 10_000;
/** Not again within this time: a client that stops at each start would go round and round. */
export const AGAIN_MS = 120_000;

/** What is told of a hang: no content, names or keys. */
export interface StuckTrace {
	/** The client crashed (`crash`), did not answer after a break (`back`), or a send got nowhere. */
	why: 'crash' | 'back' | 'send';
	/** What the client says of itself; undefined if it did not answer that either. */
	client?: { keysInUse: boolean; sends: { ms: number; at: string }[] };
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const TRACE = 'harmony.rescue.trace';
const TEXTS = 'harmony.rescue.texts';
const LAST = 'harmony.rescue.last';

export interface Texts {
	[conversation: string]: string;
}

/** Whether the page may load itself again now. */
export function mayRescue(store: Store, now: number): boolean {
	const last = Number(store.getItem(LAST) ?? NaN);
	return !(Math.abs(now - last) < AGAIN_MS);
}

/** Keeps the texts and the trace over the reload. Throws if the browser does not store them. */
export function stash(store: Store, now: number, texts: Texts, trace: StuckTrace): void {
	store.setItem(TEXTS, JSON.stringify(texts));
	store.setItem(TRACE, JSON.stringify({ ...trace, at: new Date(now).toISOString() }));
	store.setItem(LAST, String(now));
}

function take(store: Store, key: string): string | null {
	const value = store.getItem(key);
	if (value !== null) store.removeItem(key);
	return value;
}

/** The kept texts, once. */
export function takeTexts(store: Store): Texts {
	try {
		return (JSON.parse(take(store, TEXTS) ?? '{}') as Texts | null) ?? {};
	} catch {
		return {};
	}
}

/** What to say in the console of the hang before this load, once. */
export const takeTrace = (store: Store): string | null => take(store, TRACE);

/** What was sent and has not left, before what is in the input field. */
export function joinTexts(sent: { id: string; text: string }[], drafts: Texts): Texts {
	const all: Texts = {};
	for (const { id, text } of [...sent, ...Object.entries(drafts).map(([id, text]) => ({ id, text }))]) {
		if (text.trim()) all[id] = all[id] ? `${all[id]}\n${text}` : text;
	}
	return all;
}

/** Whether something is written in a field that a reload would empty. The message fields
 * (`data-message-field`) are kept. */
export function writesElsewhere(root: Pick<ParentNode, 'querySelectorAll'>): boolean {
	const fields = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input');
	return [...fields].some(
		(f) => !f.hasAttribute('data-message-field') && !/^(checkbox|radio|range|button|submit|hidden|color)$/.test(f.type) && f.value !== f.defaultValue
	);
}

/** Whether an error of the page is the end of the chat client: the WebAssembly module stopped in
 * the middle of something, and what it held stays held. The other modules can go on. */
export function isCrash(error: unknown): boolean {
	return error instanceof WebAssembly.RuntimeError && !/harmony_(highlight|sframe|push)/.test(error.stack ?? '');
}

/** Calls `stuck` once `answer` has not come for [`STUCK_MS`] of time in which `awake`, and each
 * second after that until it says that it did something, or the answer comes. */
export function watchAnswer(answer: Promise<unknown>, awake: () => boolean, stuck: () => boolean | Promise<boolean>): void {
	let seconds = 0;
	let busy = false;
	const timer = setInterval(async () => {
		if (busy || !awake() || ++seconds * 1000 < STUCK_MS) return;
		busy = true;
		if (await stuck()) clearInterval(timer);
		busy = false;
	}, 1000);
	const done = () => clearInterval(timer);
	answer.then(done, done);
}
