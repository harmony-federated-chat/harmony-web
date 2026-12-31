// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A client that has stopped answering is loaded again by the page itself. What was written is
// back in the message fields, what was on its way is back as "not sent", and what the client was waiting for is told in the console after it.

/** How long the client may give no answer on a page that is shown and online. */
export const STUCK_MS = 10_000;
/** Only so often within that time: a client that stops at each start would go round and round. */
export const RELOADS = 3;
export const RELOADS_MS = 600_000;

/** What is told of a hang: no content, names or keys. */
export interface StuckTrace {
	/** The client crashed (`crash`), did not answer after a break (`back`), a send got nowhere (`send`), or
	 * the user loaded the page again after being told of it (`user`). */
	why: 'crash' | 'back' | 'send' | 'user';
	/** What the client says of itself; undefined if it did not answer that either. */
	client?: { keysInUse: boolean; sends: { ms: number; at: string; here: number }[] };
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const TRACE = 'harmony.rescue.trace';
const KEPT = 'harmony.rescue.kept';
const TIMES = 'harmony.rescue.times';

/** A message that was on its way. Its nonce stays, so that one the server already has is not
 * posted twice. */
export interface KeptMessage {
	conversationId: string;
	nonce: string;
	content: string;
	createdAt: number;
	replyTo?: string;
	sticker?: string;
}

/** What is kept over the reload, for one account. */
export interface Kept {
	account: string;
	drafts: Record<string, string>;
	sent: KeptMessage[];
}

function reloads(store: Store, now: number): number[] {
	let times: unknown;
	try {
		times = JSON.parse(store.getItem(TIMES) ?? '[]');
	} catch (e) {
		// A broken entry is none; a browser without storage cannot count.
		if (!(e instanceof SyntaxError)) throw e;
	}
	return Array.isArray(times) ? times.filter((t) => typeof t === 'number' && Math.abs(now - t) < RELOADS_MS) : [];
}

/** Whether the page may load itself again now. Not in a browser that cannot count the times. */
export function mayRescue(store: () => Store, now: number): boolean {
	try {
		return reloads(store(), now).length < RELOADS;
	} catch {
		return false;
	}
}

/** Keeps `kept` and the trace over the reload, and counts it. Throws if the browser does not
 * store them. */
export function stash(store: Store, now: number, kept: Kept, trace: StuckTrace): void {
	store.setItem(TIMES, JSON.stringify([...reloads(store, now), now]));
	store.setItem(TRACE, JSON.stringify({ ...trace, at: new Date(now).toISOString() }));
	store.setItem(KEPT, JSON.stringify(kept));
}

function take(store: () => Store, key: string): string | null {
	try {
		const value = store().getItem(key);
		if (value !== null) store().removeItem(key);
		return value;
	} catch {
		return null;
	}
}

/** What was kept for `account`, once. What is another account's goes. */
export function takeKept(store: () => Store, account: string): Kept | null {
	try {
		const kept = JSON.parse(take(store, KEPT) ?? 'null') as Kept | null;
		return kept?.account === account ? kept : null;
	} catch {
		return null;
	}
}

/** At a sign-out. */
export const dropKept = (store: () => Store): void => void take(store, KEPT);

/** What to say in the console of the hang before this load, once. */
export const takeTrace = (store: () => Store): string | null => take(store, TRACE);

/** Whether the page shows what may exist only there, such as a code that is shown once: in a
 * dialog, or anywhere in the settings. */
export const showsMore = (root: Pick<ParentNode, 'querySelector'>, path: string): boolean =>
	/^\/settings(\/|$)/.test(path) || root.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]') !== null;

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
		try {
			if (await stuck()) clearInterval(timer);
		} catch (e) {
			console.warn('Could not look at a client that has stopped:', e);
		} finally {
			busy = false;
		}
	}, 1000);
	const done = () => clearInterval(timer);
	answer.then(done, done);
}
